from io import BytesIO
from threading import BoundedSemaphore
from types import SimpleNamespace

import numpy as np
import pytest
from PIL import Image

from src.image_analysis import ImageAnalysis, ImageLimits, SqueezeNet
from src.video import performance
from src.video.continuous import ContinuousVideo
from src.video.performance import VideoPerformance, measure
from src.video.urban import TrackSession, UrbanDetector
from src.water_segmentation import WaterSegmentation
from test_continuous_video import PATH, Source
from test_intelligence_ledger import app_for, client_for, wait_for
from test_video_analysis import PAYLOAD


def test_opt_in_monotonic_aggregation_and_shutdown(monkeypatch):
    clock = [100.0]
    monkeypatch.setattr(performance, 'monotonic', lambda: clock[0])
    trace = VideoPerformance()
    trace.start()
    trace.request_stop()

    def work():
        for _ in range(300):
            with measure('fixture.stage'):
                clock[0] += .001

    trace.run_worker('capture', work)
    clock[0] += .2
    trace.run_worker('inference', lambda: None)
    with measure('disabled.stage'):
        pass
    report = trace.snapshot()
    stage = report['timings']['fixture.stage']
    assert stage['count'] == 300 and stage['recent_sample_count'] == 256
    assert stage['total_ms'] == pytest.approx(300)
    assert stage['median_recent_ms'] == pytest.approx(1)
    assert 'disabled.stage' not in report['timings']
    assert report['shutdown_ms'] == pytest.approx({'capture': 300, 'inference': 500})
    assert report['both_workers_shutdown_ms'] == pytest.approx(500)


def test_queue_overflow_and_superseded_are_counted_separately(monkeypatch):
    trace = VideoPerformance()
    trace.start()
    source = Source()
    images = SimpleNamespace(slots=BoundedSemaphore(1))
    session = ContinuousVideo(source, images, 1, detector=object(), water=object(), performance=trace)
    dispatched = []
    monkeypatch.setattr(session, '_predict', lambda name, run, frame: dispatched.append((name, frame.sequence)))
    for timestamp in (0, .1, .2):
        session.offer(source.frame(b'jpeg', timestamp))
    session.capture_done.set()
    trace.run_worker('inference', session._infer)
    report = trace.snapshot()
    assert dispatched == [('urban', 3)] and session.dropped == 2
    assert report['counters']['queue_overflow'] == 1
    assert report['counters']['queue_superseded'] == 1
    assert report['capture']['latest']['media_seconds'] == .2
    assert report['timings']['queue.wait']['count'] == 2
    assert report['timings']['urban.queue_wait']['count'] == 1
    assert report['model_frames']['urban']['dispatched']['media_seconds'] == .2
    assert report['model_frames']['urban']['returned']['media_seconds'] == .2
    assert report['queue_pending'] == 0


def test_stop_drains_queue_without_changing_drop_counter():
    trace = VideoPerformance()
    trace.start()
    source = Source()
    session = ContinuousVideo(source, None, 1, performance=trace)
    session.offer(source.frame(b'jpeg', 0))
    session.request_stop()
    report = trace.snapshot()
    assert report['counters']['shutdown_discard'] == 1
    assert report['queue_pending'] == 0 and session.dropped == 0
    assert report['stop_requested'] and report['both_workers_shutdown_ms'] is None


def test_model_stages_are_measured_without_adding_prediction_fields(tmp_path, monkeypatch):
    trace = VideoPerformance()
    trace.start()
    limits = ImageLimits()
    image = BytesIO()
    Image.new('RGB', (40, 30)).save(image, format='JPEG')
    payload = bytearray(image.getvalue())
    frame = Source().frame(bytes(payload), 1.5)
    urban = UrbanDetector(tmp_path)
    monkeypatch.setattr(urban, 'ready', lambda: SimpleNamespace(run=lambda *_: [np.zeros((1, 3549, 85), dtype=np.float32)]))
    water = WaterSegmentation(tmp_path / 'unused')
    water.session = SimpleNamespace(run=lambda *_: [np.zeros((1, 4, 384, 384), dtype=np.float32)])
    classifier = SqueezeNet(tmp_path)
    classifier.session = SimpleNamespace(run=lambda *_: [np.array([1, 2], dtype=np.float32)],
                                         get_inputs=lambda: [SimpleNamespace(name='input')])
    classifier.labels = (('0', 'one'), ('1', 'two'))
    images = ImageAnalysis(classifier, limits)
    results = []

    def work():
        results.extend((urban.detect(frame, TrackSession(), limits),
                        water.segment_continuous(payload, limits), images.classify(payload, 1)))

    trace.run_worker('inference', work)
    stages = trace.snapshot()['timings']
    for model in ('urban', 'water', 'classification'):
        for stage in ('ready', 'preprocessing', 'onnx', 'postprocessing'):
            assert stages[f'{model}.{stage}']['count'] == 1
    assert stages['water.mask_encoding']['count'] == stages['water.preview_encoding']['count'] == 1
    assert all('performance' not in result.model_dump() for result in results)


def test_recorded_api_opt_in_collects_capture_without_changing_contract(tmp_path):
    app = app_for(tmp_path)
    trace = VideoPerformance()
    app.state.continuous_performance = trace
    with client_for(app) as client:
        reply = client.post(PATH + '?source=recorded&storage=permanent', content=PAYLOAD)
        assert reply.status_code == 200
        source_id = reply.json()['id']
        status = wait_for(client, PATH + '/' + source_id)
        assert status['status'] == 'ended' and 'performance' not in status
        exported = client.get(PATH + '/ledger/sessions/' + reply.json()['session_id'] + '/export').json()
        assert all('performance' not in event for event in exported['events'])
    report = trace.snapshot()
    assert report['capture']['frame_count'] == 4
    assert report['capture']['latest']['media_seconds'] == .3
    assert report['timings']['capture.decode']['count'] == 5  # includes EOF read
    assert report['timings']['capture.frame_preprocessing']['count'] == 4
    assert report['timings']['capture.jpeg_encoding']['count'] == 4
    assert report['workers_finished'] == ['capture', 'inference']
