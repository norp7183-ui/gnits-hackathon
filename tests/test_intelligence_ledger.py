import time
import os
from dataclasses import replace
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from src.app import create_app
from src.database import DatabaseError, SQLiteWorkspace
from src.image_analysis import ImageAnalysis, ImageLimits
from src.video.ledger import Ledger, TTL
from src.video_analysis import VideoAnalysis, VideoLimits
from test_continuous_video import HEADERS, PATH, Source
from test_video_analysis import FakeDecoder, PAYLOAD, StubModel


class Decoder(FakeDecoder):
    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.streams.video[0].width = 32
        self.streams.video[0].height = 32

    def close(self):
        pass


def app_for(tmp_path, persistent=True):
    images = ImageAnalysis(StubModel(), ImageLimits())
    video = VideoAnalysis(images, replace(VideoLimits(reserve_bytes=0), upload_bytes=1024), tmp_path / 'scratch')
    video.decoder = Decoder(timestamps=(0, .1, .2, .3))
    return create_app(database_path=tmp_path / 'ledger.db' if persistent else None,
                      image_analysis=images, video_analysis=video)


def client_for(app):
    return TestClient(app, base_url='http://localhost', client=('127.0.0.1', 12345), headers=HEADERS)


def wait_for(client, url):
    deadline = time.monotonic() + 8
    while time.monotonic() < deadline:
        snapshot = client.get(url).json()
        if not snapshot['active'] and not client.get(PATH + '/ledger/settings').json()['pending']:
            return snapshot
        time.sleep(.05)
    raise AssertionError('Session did not finish')


def test_recorded_persistence_export_recovery_and_deletion(tmp_path):
    with client_for(app_for(tmp_path)) as client:
        reply = client.post(PATH + '?source=recorded&storage=permanent&evidence=true', content=PAYLOAD)
        assert reply.status_code == 200, reply.text
        info = reply.json()
        status = wait_for(client, PATH + '/' + info['id'])
        assert status['status'] == 'ended' and status['session_id'] == info['session_id']
        url = PATH + '/ledger/sessions/' + info['session_id']
        events = client.get(url + '/events').json()['items']
        assert {'session_started', 'source_opened', 'classification', 'evidence', 'session_ended'} <= {e['type'] for e in events}
        assert client.get(url + '/events?event_type=classification').json()['items'][0]['data']['predictions'][0]['score'] == .65
        filtered = client.get(PATH + '/ledger/events?source=RECORDED&model=test&event_type=classification&limit=1').json()
        assert len(filtered['items']) == 1 and filtered['next_offset'] is None
    with client_for(app_for(tmp_path)) as client:
        assert client.get(PATH + '/ledger/sessions?source=RECORDED').json()['items'][0]['id'] == info['session_id']
        assert client.get(url + '/export').json()['events'] == events
        assert client.delete(url).status_code == 204
        assert client.get(url).status_code == 404


def test_emulator_and_session_expiry(tmp_path):
    app = app_for(tmp_path)
    with client_for(app) as client:
        info = client.post(PATH + '?source=emulated&delay_ms=20&drop_every=2&disconnect_after=2', content=PAYLOAD).json()
        status = wait_for(client, PATH + '/' + info['id'])
        assert status['status'] == 'failed' and status['transport_drops'] == 1
        url = PATH + '/ledger/sessions/' + info['session_id']
        events = client.get(url + '/events').json()['items']
        assert any(e['type'] == 'source_disconnect' for e in events)
        assert all(e['source'] == 'EMULATED' for e in events)
        assert client.get(PATH + '/ledger/sessions').json()['items'] == []
        app.state.intelligence_ledger.sessions[info['session_id']].ended -= TTL + 1
        assert client.get(url).status_code == 404


def test_invalid_oversized_and_path(tmp_path):
    with client_for(app_for(tmp_path, False)) as client:
        assert client.post(PATH + '?source=recorded', content=b'').status_code == 400
        assert client.post(PATH + '?source=recorded', content=b'x' * 1025).status_code == 413
        info = client.post(PATH + '?source=recorded', content=b'../../private').json()
        assert wait_for(client, PATH + '/' + info['id'])['status'] == 'unavailable'
        assert client.get(PATH + '/ledger/sessions/not-a-uuid').status_code == 422
        assert client.post(PATH + '?source=recorded&storage=permanent', content=PAYLOAD).status_code == 503


def test_capture_only_and_analysis_toggle(tmp_path):
    app = app_for(tmp_path, False)
    app.state.video_analysis.decoder = Decoder(timestamps=(0, .5, 1.0, 1.5))
    with client_for(app) as client:
        info = client.post(PATH + '?source=recorded&analysis_enabled=false', content=PAYLOAD).json()
        url = PATH + '/' + info['id']
        deadline = time.monotonic() + 1
        while time.monotonic() < deadline:
            status = client.get(url).json()
            if status['frame']:
                break
            time.sleep(.05)
        assert status['frame'] and not status['analysis_enabled'] and status['prediction'] is None
        assert client.put(url + '/analysis?enabled=true').json()['analysis_enabled']
        status = wait_for(client, url)
        assert status['prediction'] and status['prediction']['frame_id']


def test_tracking_dedup_and_database_failure(tmp_path, monkeypatch):
    db = SQLiteWorkspace(tmp_path / 'ledger.db')
    ledger = Ledger(db)
    source = Source()
    session = ledger.create(source, 'permanent', 'urban')
    detection = {'track_id': 1, 'label': 'car', 'confidence': .8}
    result = {'model': 'YOLOX-Nano', 'detections': [detection], 'retained_tracks': []}
    session.prediction('urban', source.frame(b'jpeg'), result)
    session.prediction('urban', source.frame(b'jpeg'), result)
    session.track_times[1] -= 5
    session.prediction('urban', source.frame(b'jpeg'), {**result, 'detections': [{**detection, 'confidence': .4}]})
    session.prediction('urban', source.frame(b'jpeg'), {**result, 'detections': [], 'retained_tracks': [{'track_id': 1}]})
    session.prediction('urban', source.frame(b'jpeg'), {**result, 'detections': []})
    assert [e['type'] for e in session.events] == ['session_started', 'track_appeared', 'detections', 'track_changed', 'track_disappeared']

    def broken(*args, **kwargs):
        raise DatabaseError('fixture')

    monkeypatch.setattr(db, 'transaction', broken)
    ledger.start()
    ledger.close()
    assert ledger.lost == 5 and ledger.error


def test_database_failure_does_not_interrupt_video(tmp_path, monkeypatch):
    app = app_for(tmp_path)
    with client_for(app) as client:
        def broken(*args, **kwargs):
            raise DatabaseError('fixture')

        monkeypatch.setattr(app.state.intelligence_ledger.database, 'transaction', broken)
        info = client.post(PATH + '?source=recorded&storage=permanent', content=PAYLOAD).json()
        status = wait_for(client, PATH + '/' + info['id'])
        assert status['status'] == 'ended' and status['prediction']['result']['predictions']
        assert client.get(PATH + '/ledger/settings').json()['lost_events'] > 0


def test_interrupted_recovery_and_retention(tmp_path):
    db = SQLiteWorkspace(tmp_path / 'recovery.db')
    with db.transaction() as conn:
        conn.execute("INSERT INTO intelligence_sessions VALUES ('old','source','RECORDED','urban','2000-01-01','2000-01-02','ended')")
        conn.execute("INSERT INTO intelligence_sessions VALUES ('active','source','RECORDED','urban','2000-01-01',NULL,'running')")
    ledger = Ledger(db)
    ledger.start()
    ledger.close()
    with db.transaction(write=False) as conn:
        rows = conn.execute('SELECT id,status FROM intelligence_sessions').fetchall()
    assert [tuple(row) for row in rows] == [('active', 'interrupted')]


@pytest.mark.skipif(not os.getenv('GUARDIAN_H5_TEST_VIDEO'), reason='requires authorized recorded media and staged models')
def test_genuine_combined_saved_observations(tmp_path):
    app = create_app(database_path=tmp_path / 'real.db')
    media = Path(os.environ['GUARDIAN_H5_TEST_VIDEO']).read_bytes()
    with client_for(app) as client:
        info = client.post(PATH + '?source=recorded&mode=combined&storage=permanent', content=media).json()
        source_url = PATH + '/' + info['id']
        event_url = PATH + '/ledger/sessions/' + info['session_id']
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            status = client.get(source_url).json()
            items = client.get(event_url + '/events').json()['items']
            if {'detections', 'water_coverage'} <= {row['type'] for row in items}:
                break
            if not status['active']:
                pytest.fail('Combined source ended before both model samples were logged')
            time.sleep(.1)
        assert client.delete(source_url).status_code == 204
        wait_for(client, source_url)
        events = client.get(event_url + '/export').json()['events']
        detections = next(e for e in events if e['type'] == 'detections')
        water = next(e for e in events if e['type'] == 'water_coverage')
        assert detections['frame_id'] != water['frame_id']
        assert detections['data']['model_identity']['sha256'] and water['data']['model_identity']['sha256']
        assert 0 <= water['data']['visible_water_percent'] <= 100
        assert 'data' not in water['data']['mask']
