import base64
from io import BytesIO
import struct
from threading import Event
from types import SimpleNamespace

from fastapi.testclient import TestClient
from PIL import Image
import pytest

from src.api import routes_continuous_video as routes
from src.video import e88_worker
from src.video.e88 import E88_SOURCE, E88MirrorSource, MirrorCaptureError
from src.video.sources import JpegSource
from src.video.urban import Detection, UrbanResult
from test_continuous_video import HEADERS, PATH
from test_intelligence_ledger import app_for, client_for, wait_for


BOUNDS = (0, 0, 64, 32)


def jpeg():
    with BytesIO() as output:
        Image.new('RGB', (64, 32), (120, 60, 40)).save(output, 'JPEG')
        return output.getvalue()


def read_packet(pipe):
    length, = struct.unpack('!I', pipe.read(4))
    return pipe.read(length)


def test_capture_rejects_changed_geometry_and_blank_camera():
    bounds = iter([BOUNDS, (1, 0, 65, 32)])
    window = SimpleNamespace(bounds=lambda: next(bounds))
    with pytest.raises(MirrorCaptureError, match='visibility or dimensions changed'):
        e88_worker.capture_image(window, BOUNDS, lambda **_: Image.new('RGB', (64, 32)))
    with pytest.raises(MirrorCaptureError, match='black'):
        e88_worker.camera_sample(Image.new('RGB', (64, 32)))


def test_capture_targets_only_the_verified_window_client():
    window = SimpleNamespace(hwnd=123, bounds=lambda: BOUNDS)
    calls = []

    def grab(**kwargs):
        calls.append(kwargs)
        return Image.new('RGB', (64, 32), 'red')

    assert e88_worker.capture_image(window, BOUNDS, grab).size == (64, 32)
    assert calls == [{'window': window, 'width': 64, 'height': 32}]


def test_window_validation_allows_background_but_rejects_minimized_and_changed_identity():
    import ctypes
    from ctypes import wintypes

    mirror = object.__new__(e88_worker.MirrorWindow)
    mirror.hwnd = 123
    mirror.pid = 456
    mirror._pid = lambda: 456
    mirror.limits = SimpleNamespace(dimension=2048, pixels=2048 * 2048)

    def title(hwnd, buffer, size):
        buffer.value = e88_worker.TITLE
        return len(buffer.value)

    def rect(hwnd, pointer):
        ctypes.cast(pointer, ctypes.POINTER(wintypes.RECT)).contents.right = 64
        ctypes.cast(pointer, ctypes.POINTER(wintypes.RECT)).contents.bottom = 32
        return 1

    mirror.user = SimpleNamespace(IsWindow=lambda _: True, GetWindowTextW=title,
                                  IsWindowVisible=lambda _: True, IsIconic=lambda _: False,
                                  GetClientRect=rect, ClientToScreen=lambda *_: True)
    assert mirror.bounds() == BOUNDS
    mirror.user.IsIconic = lambda _: True
    with pytest.raises(MirrorCaptureError, match='do not minimize'):
        mirror.bounds()
    mirror._pid = lambda: 789
    with pytest.raises(MirrorCaptureError, match='disconnected or closed'):
        mirror.bounds()


def test_worker_protocol_reports_occlusion_before_and_after_valid_frame(monkeypatch):
    monkeypatch.setattr(e88_worker, 'sleep', lambda _: None)

    def unavailable():
        raise MirrorCaptureError('Mirror is occluded')

    stream = BytesIO()
    e88_worker.capture(stream, 10, window=SimpleNamespace(bounds=unavailable), grab=lambda **_: None)
    stream.seek(0)
    assert stream.read(1) == b'0' and read_packet(stream) == b'Mirror is occluded'

    calls = iter([BOUNDS, BOUNDS, BOUNDS])

    def intermittent():
        return next(calls, None) or unavailable()

    stream = BytesIO()
    e88_worker.capture(stream, 10, window=SimpleNamespace(bounds=intermittent),
                       grab=lambda **_: Image.new('RGB', (64, 32), (120, 60, 40)))
    stream.seek(0)
    assert stream.read(1) == b'1'
    with Image.open(BytesIO(read_packet(stream))) as frame:
        assert frame.size == (64, 32)
    assert struct.unpack('!I', stream.read(4))[0] == 0
    assert read_packet(stream) == b'Mirror is occluded'


def test_worker_detects_frozen_mirror(monkeypatch):
    clock = [0.0]
    monkeypatch.setattr(e88_worker, 'monotonic', lambda: clock[0])

    def advance(seconds):
        clock[0] += seconds

    monkeypatch.setattr(e88_worker, 'sleep', advance)
    stream = BytesIO()
    e88_worker.capture(stream, 1, window=SimpleNamespace(bounds=lambda: BOUNDS),
                       grab=lambda **_: Image.new('RGB', (64, 32), (120, 60, 40)))
    stream.seek(0)
    assert stream.read(1) == b'1'
    for _ in range(10):
        assert read_packet(stream).startswith(b'\xff\xd8')
    assert struct.unpack('!I', stream.read(4))[0] == 0
    assert b'stopped changing' in read_packet(stream)


def test_source_reads_frames_and_disconnect_and_closes_own_pipe(monkeypatch):
    data = jpeg()
    error = b'Mirror disconnected'
    stream = BytesIO(b'1' + struct.pack('!I', len(data)) + data + struct.pack('!II', 0, len(error)) + error)
    terminated = Event()
    process = SimpleNamespace(stdout=stream, poll=lambda: 0 if terminated.is_set() else None,
                              terminate=terminated.set, wait=lambda timeout: 0)
    commands = []

    def spawn(command, **kwargs):
        commands.append(command)
        return process

    monkeypatch.setattr('src.video.sources.subprocess.Popen', spawn)
    source = E88MirrorSource(10)
    source.open()
    frame = source.get_next_frame(Event())
    assert frame.source == E88_SOURCE and frame.jpeg == data and frame.media_seconds is None
    with pytest.raises(MirrorCaptureError, match='Mirror disconnected'):
        source.get_next_frame(Event())
    source.close()
    assert terminated.is_set() and stream.closed
    assert commands[0][-2:] == ['src.video.e88_worker', '10']


class FakeMirror(JpegSource):
    source = E88_SOURCE

    def __init__(self, capture_fps):
        super().__init__()
        self.capture_fps = capture_fps
        self.disconnect = Event()
        self.closed = False

    def open(self):
        pass

    def get_next_frame(self, stop):
        if stop.wait(.025):
            return None
        if self.disconnect.is_set():
            raise MirrorCaptureError('GUARDIAN-USB-Mirror disconnected or closed')
        return self.frame(jpeg())

    def close(self):
        self.closed = True


class FakeDetector:
    def detect(self, frame, tracker, limits):
        assert frame.source == E88_SOURCE
        return UrbanResult(width=64, height=32, inference_ms=1.5,
                           detections=[Detection(label='car', confidence=.8, xyxy=(10, 8, 40, 28), track_id=1)],
                           visible_counts={'car': 1}, tracks_started=1, retained_tracks=[])


def enabled_app(tmp_path, monkeypatch, factory=FakeMirror):
    monkeypatch.setenv('GUARDIAN_LOCAL_E88', '1')
    monkeypatch.setattr(routes, 'sys', SimpleNamespace(platform='win32'))
    monkeypatch.setattr(routes, 'E88MirrorSource', factory)
    app = app_for(tmp_path)
    app.state.urban_detector = FakeDetector()
    return app


def test_e88_disabled_and_nonlocal_guard(tmp_path, monkeypatch):
    monkeypatch.delenv('GUARDIAN_LOCAL_E88', raising=False)
    app = app_for(tmp_path)
    with client_for(app) as client:
        assert client.post(PATH + '/e88').status_code == 503
        assert client.post(PATH + '/e88', headers={'X-Guardian': 'continuous-video', 'Origin': 'https://remote.example'}).status_code == 403
        monkeypatch.setenv('GUARDIAN_LOCAL_E88', '1')
        monkeypatch.setattr(routes, 'sys', SimpleNamespace(platform='linux'))
        assert client.post(PATH + '/e88').status_code == 503


def test_e88_start_annotation_stop_and_session_only(tmp_path, monkeypatch):
    import time

    app = enabled_app(tmp_path, monkeypatch)
    with client_for(app) as client:
        reply = client.post(PATH + '/e88?capture_fps=10&sample_fps=5&storage=permanent')
        assert reply.status_code == 200, reply.text
        info = reply.json()
        assert info['storage'] == 'session'
        url = PATH + '/' + info['id']
        assert client.post(PATH + '/e88').status_code == 409
        assert client.post(PATH + '?source=recorded').status_code == 409
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            response = client.get(url + '/annotated')
            if response.status_code == 200:
                break
            time.sleep(.05)
        assert response.status_code == 200, response.text
        sample = response.json()
        assert response.headers['Cache-Control'] == 'no-store'
        assert sample['source'] == E88_SOURCE and sample['session_id'] == info['session_id']
        assert sample['origin'] == 'REAL MODEL' and sample['review_status'] == 'UNREVIEWED'
        assert sample['frame_id'] == f"{info['id']}:{sample['sequence']}"
        assert sample['result']['detections'][0]['confidence'] == .8 and sample['latency_ms'] >= 0
        with Image.open(BytesIO(base64.b64decode(sample['annotated_jpeg']))) as annotated:
            assert annotated.size == (64, 32)
        assert 'jpeg' not in sample
        status = client.get(url).json()
        assert status['source'] == E88_SOURCE and status['prediction']['result']['kind'] == 'urban_detection'
        assert status['fps'] >= 0 and status['inference_fps'] >= 0
        assert app.state.continuous.frames.maxsize == 2
        assert client.delete(url).status_code == 204
        assert wait_for(client, url)['status'] == 'stopped'
        assert app.state.continuous.source.closed
        assert client.get(url + '/annotated').status_code == 409
        with app.state.intelligence_ledger.database.transaction(write=False) as db:
            assert db.execute('SELECT count(*) FROM intelligence_sessions').fetchone()[0] == 0
            assert db.execute('SELECT count(*) FROM intelligence_events').fetchone()[0] == 0


def test_e88_missing_window_and_disconnect_clear_images(tmp_path, monkeypatch):
    class MissingMirror(FakeMirror):
        def open(self):
            raise MirrorCaptureError('GUARDIAN-USB-Mirror window not found')

    app = enabled_app(tmp_path, monkeypatch, MissingMirror)
    with client_for(app) as client:
        info = client.post(PATH + '/e88').json()
        url = PATH + '/' + info['id']
        result = wait_for(client, url)
        assert result['status'] == 'unavailable' and 'not found' in result['error']
        assert result['frame'] is None and result['prediction'] is None
        monkeypatch.setattr(routes, 'E88MirrorSource', FakeMirror)
        info = client.post(PATH + '/e88').json()
        url = PATH + '/' + info['id']
        import time
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline and client.get(url).json()['frame'] is None:
            time.sleep(.05)
        assert client.get(url).json()['frame'] is not None
        app.state.continuous.source.disconnect.set()
        result = wait_for(client, url)
        assert result['status'] == 'failed' and 'disconnected' in result['error']
        assert result['frame'] is None and result['prediction'] is None
        assert client.get(url + '/annotated').status_code == 409
