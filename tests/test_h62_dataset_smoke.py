import csv
import hashlib

import pytest
from httpx import ReadTimeout

from scripts import h62_dataset_smoke as harness
from scripts.h62_dataset_smoke import compare_boxes, select_media


def manifest(tmp_path, collection='demonstration', relative='01_DEMONSTRATION_MEDIA/example.webm', digest=None):
    media = tmp_path / relative
    media.parent.mkdir(parents=True, exist_ok=True)
    media.write_bytes(b'fixture')
    row = dict(media_id='demo', collection=collection, media_type='video', relative_path=relative,
               license_name='CC0', license_url='https://example.com/license', source_page_url='https://example.com/source',
               file_size_bytes=7, sha256=digest or hashlib.sha256(b'fixture').hexdigest())
    folder = tmp_path / '04_MANIFESTS'
    folder.mkdir(exist_ok=True)
    with (folder / 'MASTER_MANIFEST.csv').open('w', newline='', encoding='utf-8') as handle:
        writer = csv.DictWriter(handle, fieldnames=row)
        writer.writeheader()
        writer.writerow(row)
    return media


def test_demo_manifest_and_hash(tmp_path):
    media = manifest(tmp_path)
    assert select_media(tmp_path, ['demo'])[0][1] == media
    media.write_bytes(b'changed')
    with pytest.raises(ValueError, match='SHA-256'):
        select_media(tmp_path, ['demo'])


def test_evaluation_and_path_rejection(tmp_path):
    manifest(tmp_path, collection='evaluation', relative='02_INDEPENDENT_EVALUATION_MEDIA/example.webm')
    with pytest.raises(ValueError, match='Only demonstration'):
        select_media(tmp_path, ['demo'])
    manifest(tmp_path, relative='01_DEMONSTRATION_MEDIA/../outside.webm')
    with pytest.raises(ValueError, match='Only demonstration'):
        select_media(tmp_path, ['demo'])
    with pytest.raises(ValueError, match='distinct'):
        select_media(tmp_path, ['demo', 'demo'])


def test_model_comparison_disregards_track_ids():
    old = {'label': 'person', 'confidence': .35, 'xyxy': [1, 2, 3, 4], 'track_id': 7}
    replay = {**old, 'track_id': 1}
    assert compare_boxes([old], [replay])
    assert not compare_boxes([old], [{**replay, 'confidence': .5}])
    assert not compare_boxes([old], [{**replay, 'xyxy': [1, 2, 3, 5]}])


class Reply:
    def __init__(self, payload):
        self.payload = payload

    def raise_for_status(self):
        pass

    def json(self):
        return self.payload


def snapshot(media, urban, water, active=True, status=None):
    return dict(active=active, status=status or ('running' if active else 'ended'),
                frame={'media_seconds': media} if media is not None else None,
                models={name: dict(completed=int(value is not None), error=None,
                                   prediction={'media_seconds': value} if value is not None else None)
                        for name, value in (('urban', urban), ('water', water))})


def observation(kind, media):
    return dict(type=kind, media_seconds=media, frame_id=f'source:{media}',
                session_id='session', source='RECORDED')


class SmokeClient:
    def __init__(self, phases, events, *, drain=True):
        self.phases = phases
        self.events = events
        self.drain = drain
        self.polls = 0
        self.current = None
        self.stopped = False
        self.exported = False

    def post(self, path, content):
        assert path.startswith(harness.API) and content == b'fixture'
        return Reply({'id': 'source', 'session_id': 'session'})

    def get(self, path, params=None):
        if path.endswith('/settings'):
            return Reply(dict(pending=0 if self.drain else 1, lost_events=0, storage_error=None))
        if path.endswith('/export'):
            self.exported = True
            return Reply(dict(session={'id': 'session'}, events=self.events))
        if path.endswith('/events'):
            items = self.current[1]
            return Reply(dict(items=[e for e in items if e['type'] == params['event_type']], next_offset=None))
        assert path.endswith('/source')
        if self.stopped:
            state = self.current[0]
            return Reply({**state, 'active': not self.drain,
                          'status': ('stopped' if self.drain else 'stopping') if state['active'] else state['status'],
                          'frame': None})
        self.current = self.phases[min(self.polls, len(self.phases) - 1)]
        self.polls += 1
        return Reply(self.current[0])

    def delete(self, path):
        assert path.endswith('/source')
        self.stopped = True
        return Reply(None)


@pytest.fixture
def run_smoke(tmp_path, monkeypatch):
    clock = [0.0]

    def advance(seconds):
        clock[0] += seconds

    monkeypatch.setattr(harness, 'monotonic', lambda: clock[0])
    monkeypatch.setattr(harness, 'sleep', advance)
    media = tmp_path / 'recording.webm'
    media.write_bytes(b'fixture')

    def run(phases, events, *, drain=True):
        client = SmokeClient(phases, events, drain=drain)
        exported, report = harness.smoke(client, media, seconds=1)
        assert client.stopped
        return client, exported, report

    return run


def test_smoke_early_only_is_partial(run_smoke):
    early = [observation('detections', 0), observation('water_coverage', .033)]
    _, exported, report = run_smoke([(snapshot(.4, 0, .033), early),
                                    (snapshot(None, 0, .033, active=False), early)], early)
    assert exported is not None and report['outcome'] == 'partial_completion'
    assert report['latest_capture_media_seconds'] == .4
    assert report['latest_processed_media_seconds'] == .033
    assert report['model_observation_media_seconds'] == {'urban': [0], 'water': [.033]}


def test_smoke_one_later_model_is_partial(run_smoke):
    events = [observation('detections', 15.5), observation('water_coverage', 14.9)]
    _, _, report = run_smoke([(snapshot(16, 15.5, 14.9, active=False), events)], events)
    assert report['outcome'] == 'partial_completion'
    assert report['latest_processed_media_seconds'] == 15.5


def test_smoke_later_saved_observations_succeed(run_smoke):
    early = [observation('detections', 0), observation('water_coverage', .033)]
    later = early + [observation('detections', 15), observation('water_coverage', 15.25)]
    phases = [(snapshot(.4, 0, .033), early)] + [(snapshot(16, 15, 15.25), early)] * 8
    phases.append((snapshot(17, 15, 15.25), later))
    client, _, report = run_smoke(phases, later)
    assert client.polls == 10 and client.exported
    assert report['outcome'] == 'success'
    assert report['latest_capture_media_seconds'] == 17
    assert report['latest_processed_media_seconds'] == 15.25
    assert report['model_observation_media_seconds'] == {'urban': [0, 15], 'water': [.033, 15.25]}
    assert report['wall_clock_seconds'] >= 1


def test_smoke_early_active_times_out(run_smoke):
    early = [observation('detections', 0), observation('water_coverage', .033)]
    _, exported, report = run_smoke([(snapshot(.4, 0, .033), early)], early)
    assert report['outcome'] == 'timeout' and exported is not None
    assert report['wall_clock_seconds'] >= 91
    assert report['latest_processed_media_seconds'] == .033


def test_smoke_shutdown_timeout(run_smoke):
    later = [observation('detections', 15), observation('water_coverage', 15)]
    client, exported, report = run_smoke([(snapshot(16, 15, 15), later)], later, drain=False)
    assert report['outcome'] == 'timeout' and 'shutdown' in report['reason']
    assert exported is None and not client.exported
    assert report['pending'] == 1


def test_smoke_processing_failure_overrides_later_evidence(run_smoke):
    later = [observation('detections', 15), observation('water_coverage', 15),
             observation('processing_error', 16)]
    _, _, report = run_smoke([(snapshot(16, 15, 15, active=False), later)], later)
    assert report['outcome'] == 'processing_failure'
    assert report['event_counts']['processing_error'] == 1


def test_smoke_live_predictions_cannot_replace_saved_frame_evidence(run_smoke):
    events = [observation('detections', 15), {**observation('water_coverage', 16), 'frame_id': None}]
    _, _, report = run_smoke([(snapshot(17, 15, 16, active=False), events)], events)
    assert report['outcome'] == 'partial_completion'
    assert report['model_observation_media_seconds'] == {'urban': [15], 'water': []}
    assert report['live_model_prediction_media_seconds'] == {'urban': [15], 'water': [16]}


def test_smoke_api_timeout_is_reported(tmp_path):
    class TimedOutClient:
        def post(self, path, content):
            raise ReadTimeout('request timed out')

    media = tmp_path / 'recording.webm'
    media.write_bytes(b'fixture')
    exported, report = harness.smoke(TimedOutClient(), media, seconds=1)
    assert exported is None and report['outcome'] == 'timeout'
    assert report['latest_processed_media_seconds'] is None
    assert report['session_id'] is None
