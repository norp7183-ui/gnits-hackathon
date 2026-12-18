"""Local demonstration-only H6 smoke test and historical frame review."""
import argparse
import base64
import csv
import hashlib
import json
import math
import os
import re
from collections import Counter
from contextlib import closing
from io import BytesIO
from pathlib import Path
import sqlite3
import sys
from time import monotonic, sleep
from uuid import uuid4

from PIL import Image, ImageDraw
from httpx import HTTPError, TimeoutException

ROOT = Path(__file__).resolve().parents[1]
API = '/api/video/continuous'
MIN_MEDIA_SECONDS = 15.0
OBSERVATION_TYPES = {'detections': 'urban', 'water_coverage': 'water'}


def select_media(root, ids):
    if not 1 <= len(ids) <= 2 or len(set(ids)) != len(ids):
        raise ValueError('Select one or two distinct demonstration IDs')
    with (root / '04_MANIFESTS/MASTER_MANIFEST.csv').open(encoding='utf-8-sig', newline='') as file:
        rows = list(csv.DictReader(file))
    selected = []
    for media_id in ids:
        if not re.fullmatch(r'[A-Za-z0-9_-]+', media_id):
            raise ValueError('Invalid demonstration ID')
        matches = [row for row in rows if row['media_id'] == media_id]
        if len(matches) != 1:
            raise ValueError(f'Missing or duplicate manifest ID: {media_id}')
        row = matches[0]
        path = (root / row['relative_path']).resolve()
        if (row['collection'] != 'demonstration' or row['media_type'] != 'video' or
                not path.is_relative_to((root / '01_DEMONSTRATION_MEDIA').resolve())):
            raise ValueError('Only demonstration videos may be processed')
        if not row['license_name'] or not row['license_url'] or not row['source_page_url']:
            raise ValueError(f'Missing licence provenance: {media_id}')
        if path.stat().st_size != int(row['file_size_bytes']) or path.stat().st_size > 80 * 1024 * 1024:
            raise ValueError(f'Invalid or oversized file: {media_id}')
        with path.open('rb') as file:
            digest = hashlib.file_digest(file, 'sha256').hexdigest()
        if digest != row['sha256'].lower():
            raise ValueError(f'SHA-256 mismatch: {media_id}')
        selected.append((row, path))
    return selected


def historical_events(database, session_id):
    with closing(sqlite3.connect(database.resolve().as_uri() + '?mode=ro', uri=True)) as db:
        row = db.execute('SELECT source FROM intelligence_sessions WHERE id=?', (session_id,)).fetchone()
        if row != ('RECORDED',):
            raise ValueError('Recorded historical session unavailable')
        events = [json.loads(row[0]) for row in db.execute(
            'SELECT payload FROM intelligence_events WHERE session_id=? ORDER BY timestamp,id', (session_id,))]
    # Only locations with actual historical model observations, no disappearance boxes.
    return [event for event in events if event['type'] in {'detections', 'track_appeared', 'water_coverage'}
            and event['frame_id'] and event['media_seconds'] is not None]


def extract_frames(path, sequences, state):
    from src.video.sources import RecordedSource
    source = RecordedSource(path.open('rb'), state.video_analysis.decoder, state.video_analysis.limits)
    try:
        source.open()
        first = None
        for sequence, raw in enumerate(source.frames, 1):
            if first is None:
                first = raw.time
            if sequence in sequences:
                image = raw.to_image()
                image.thumbnail((640, 480))
                with BytesIO() as output:
                    image.save(output, 'JPEG', quality=78)
                    source.sequence = sequence - 1
                    yield sequence, source.frame(output.getvalue(), raw.time - first)
            if sequence >= max(sequences):
                break
    finally:
        source.close()


def annotate_boxes(image, detections, title):
    output = image.copy()
    draw = ImageDraw.Draw(output)
    for detection in detections:
        box = tuple(detection['xyxy'])
        draw.rectangle(box, outline='yellow', width=2)
        draw.text((box[0], max(0, box[1] - 13)), f"{detection['label']} {detection['confidence']:.2f}", fill='yellow', stroke_width=1, stroke_fill='black')
    draw.text((4, 4), title, fill='white', stroke_width=2, stroke_fill='black')
    return output


def mask_overlay(image, mask_data, title):
    with Image.open(BytesIO(base64.b64decode(mask_data))) as mask:
        mask = mask.convert('L').resize(image.size, Image.Resampling.NEAREST)
    output = Image.composite(Image.blend(image, Image.new('RGB', image.size, '#00c8ff'), .45), image, mask)
    ImageDraw.Draw(output).text((4, 4), title, fill='white', stroke_width=2, stroke_fill='black')
    return output


def compare_boxes(historical, replay, *, subset=False):
    if len(historical) > len(replay) or (not subset and len(historical) != len(replay)):
        return False
    remaining = list(replay)
    for old in historical:
        matched = next((new for new in remaining if old['label'] == new['label']
                        and abs(old['confidence'] - new['confidence']) < .0001
                        and max(abs(a - b) for a, b in zip(old['xyxy'], new['xyxy'])) < .02), None)
        if matched is None:
            return False
        remaining.remove(matched)
    return True


def review_candidate(state, path, events, directory):
    from src.video.urban import TrackSession
    by_sequence = {}
    for event in events:
        by_sequence.setdefault(int(event['frame_id'].rsplit(':', 1)[1]), []).append(event)
    observations = []
    for sequence, frame in extract_frames(path, by_sequence, state):
        with Image.open(BytesIO(frame.jpeg)) as source_image:
            image = source_image.convert('RGB')
        for event in by_sequence[sequence]:
            if abs(frame.media_seconds - event['media_seconds']) > .002:
                observations.append(dict(sequence=sequence, type=event['type'], timestamp_match=False))
                continue
            data = event['data']
            title = f"Reconstruction {frame.media_seconds:.3f}s - unreviewed"
            if event['type'] == 'water_coverage':
                result = state.water_segmentation.segment_continuous(bytearray(frame.jpeg), state.image_analysis.limits)
                replay = result.visible_water_percent
                historical = data['visible_water_percent']
                match = (result.model.sha256 == data['model_identity']['sha256'] and
                         abs(replay - historical) < .001)
                mask_overlay(image, result.mask.data, title).save(directory / f'{sequence}-water.png')
            else:
                result = state.urban_detector.detect(frame, TrackSession(), state.image_analysis.limits)
                replay = [d.model_dump(mode='json') for d in result.detections]
                historical = data['detections'] if event['type'] == 'detections' else [data]
                match = (result.model_sha256 == data['model_identity']['sha256'] and
                         compare_boxes(historical, replay, subset=event['type'] == 'track_appeared'))
                annotate_boxes(image, replay, title).save(directory / f'{sequence}-{event["type"]}.png')
            observations.append(dict(sequence=sequence, media_seconds=frame.media_seconds, type=event['type'],
                                     timestamp_match=True, model_output_match=match, historical=historical, replay=replay))
    return observations


def media_time(frame):
    value = (frame or {}).get('media_seconds')
    return value if isinstance(value, (float, int)) and math.isfinite(value) and value >= 0 else None


def observation_times(events):
    times = {name: [] for name in OBSERVATION_TYPES.values()}
    for event in events:
        name = OBSERVATION_TYPES.get(event['type'])
        timestamp = media_time(event)
        if name and timestamp is not None and event.get('frame_id'):
            times[name].append(timestamp)
    return {name: sorted(set(values)) for name, values in times.items()}


def has_later_observations(times):
    return all(values and max(values) >= MIN_MEDIA_SECONDS for values in times.values())


def live_events(client, ledger_url):
    # Filter out track/drop events so the polling page stays small. Read all
    # pages for each model; the final saved export independently verifies them.
    events = []
    for kind in OBSERVATION_TYPES:
        offset = 0
        while offset is not None:
            reply = client.get(ledger_url + '/events', params={'event_type': kind, 'limit': 200, 'offset': offset})
            reply.raise_for_status()
            page = reply.json()
            events.extend(page['items'])
            offset = page['next_offset']
    return events


def smoke(client, path, seconds):
    started = monotonic()
    session = None
    exported = None
    status = {'status': 'unknown', 'active': False}
    settings = {}
    capture_times = []
    live_times = {name: set() for name in OBSERVATION_TYPES.values()}
    events = []
    failure = None
    timed_out = None

    def poll(source):
        reply = client.get(source)
        reply.raise_for_status()
        current = reply.json()
        timestamp = media_time(current.get('frame'))
        if timestamp is not None:
            capture_times.append(timestamp)
        for name, model in (current.get('models') or {}).items():
            timestamp = media_time(model.get('prediction'))
            if name in live_times and timestamp is not None:
                live_times[name].add(timestamp)
        return current

    try:
        with path.open('rb') as file:
            reply = client.post(API + '?source=recorded&mode=combined&storage=permanent', content=file.read())
        reply.raise_for_status()
        session = reply.json()
        source = API + '/' + session['id']
        ledger_url = API + '/ledger/sessions/' + session['session_id']
        deadline = monotonic() + seconds
        hard_deadline = deadline + 90
        try:
            while monotonic() < hard_deadline:
                status = poll(source)
                if monotonic() >= hard_deadline:
                    timed_out = 'Media progression or later model observations did not complete before the deadline'
                    break
                if status['status'] in {'failed', 'unavailable'} or any(
                        run.get('error') for run in (status.get('models') or {}).values()):
                    failure = 'Source or model reported a processing error'
                    break
                if not status['active']:
                    break
                if (monotonic() >= deadline and max(capture_times, default=-1) >= MIN_MEDIA_SECONDS
                        and has_later_observations(live_times)):
                    events = live_events(client, ledger_url)
                    if has_later_observations(observation_times(events)) and monotonic() < hard_deadline:
                        break
                sleep(.15)
            else:
                timed_out = 'Media progression or later model observations did not complete before the deadline'
        except TimeoutException as exc:
            timed_out = f'API polling timed out: {exc}'
        except HTTPError as exc:
            failure = f'API polling failed: {exc}'
        finally:
            try:
                client.delete(source).raise_for_status()
            except TimeoutException as exc:
                timed_out = f'API stop timed out: {exc}'
            except HTTPError as exc:
                failure = failure or f'API stop failed: {exc}'

        deadline = monotonic() + 60
        while monotonic() < deadline:
            status = poll(source)
            reply = client.get(API + '/ledger/settings')
            reply.raise_for_status()
            settings = reply.json()
            if not status['active'] and not settings['pending']:
                break
            sleep(.1)
        else:
            timed_out = 'Source or ledger did not drain before the shutdown deadline'

        if settings.get('lost_events') or settings.get('storage_error'):
            failure = 'Ledger reported lost events or a storage error'
        if not status['active'] and not settings.get('pending'):
            reply = client.get(ledger_url + '/export')
            reply.raise_for_status()
            exported = reply.json()
            events = exported['events']
            if exported['session']['id'] != session['session_id'] or any(
                    event['session_id'] != session['session_id'] or event['source'] != 'RECORDED'
                    for event in events):
                failure = 'Ledger session provenance mismatch'
    except TimeoutException as exc:
        timed_out = f'API request timed out: {exc}'
    except HTTPError as exc:
        failure = f'API request failed: {exc}'

    counts = Counter(event['type'] for event in events)
    times = observation_times(events)
    if status['status'] in {'failed', 'unavailable'} or counts['processing_error'] or counts['source_disconnect']:
        failure = failure or 'Source or ledger reported a processing error'
    processed_times = [timestamp for values in live_times.values() for timestamp in values]
    processed_times.extend(timestamp for values in times.values() for timestamp in values)
    # A recorded model observation also proves capture reached its frame,
    # even when the final source snapshot has already cleared the preview.
    latest_capture = max(capture_times + processed_times, default=None)
    if failure:
        outcome, reason = 'processing_failure', failure
    elif timed_out:
        outcome, reason = 'timeout', timed_out
    elif (exported is not None and status['status'] in {'ended', 'stopped'} and
          latest_capture is not None and latest_capture >= MIN_MEDIA_SECONDS and has_later_observations(times)):
        outcome, reason = 'success', 'Both models have saved observations at or beyond 15 seconds'
    else:
        outcome, reason = 'partial_completion', 'Source ended without saved observations from both models at or beyond 15 seconds'
    return exported, dict(outcome=outcome, reason=reason, status=status['status'],
                          session_id=session['session_id'] if session else None,
                          wall_clock_seconds=round(monotonic() - started, 3),
                          required_media_seconds=MIN_MEDIA_SECONDS,
                          latest_capture_media_seconds=latest_capture,
                          latest_processed_media_seconds=max(processed_times, default=None),
                          model_observation_media_seconds=times,
                          live_model_prediction_media_seconds={name: sorted(values) for name, values in live_times.items()},
                          event_counts=dict(counts),
                          pending=settings.get('pending'), lost=settings.get('lost_events'))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dataset', required=True, type=Path)
    parser.add_argument('--media', required=True, nargs='+')
    parser.add_argument('--seconds', type=int, default=20, choices=range(5, 61), metavar='5-60')
    parser.add_argument('--review-db', type=Path)
    parser.add_argument('--review-session')
    parser.add_argument('--review-sequences', nargs='+', type=int)
    parser.add_argument('--performance', action='store_true', help='Write separate development-only worker timing aggregates')
    args = parser.parse_args()
    if bool(args.review_db) != bool(args.review_session):
        parser.error('Review database and session must be supplied together')
    selected = select_media(args.dataset.resolve(), args.media)
    directory = ROOT / '.tmp/h62' / uuid4().hex[:12]
    directory.mkdir(parents=True)
    # Importing src.app initializes its default app; isolate even that database.
    os.environ['AURORA_DB_PATH'] = str(directory / 'import.db')
    os.environ['AURORA_VIDEO_SCRATCH'] = str(directory / 'scratch')
    sys.path.insert(0, str(ROOT))
    from fastapi.testclient import TestClient
    from src.app import create_app
    app = create_app(database_path=directory / 'smoke.db')
    events = historical_events(args.review_db, args.review_session) if args.review_db else []
    if args.review_sequences:
        events = [event for event in events if int(event['frame_id'].rsplit(':', 1)[1]) in args.review_sequences]
        if not events or set(args.review_sequences) != {int(event['frame_id'].rsplit(':', 1)[1]) for event in events}:
            parser.error('Every selected review sequence must have a historical observation')
    summary = []
    with TestClient(app, base_url='http://localhost', client=('127.0.0.1', 12345),
                    headers={'X-Guardian': 'continuous-video'}) as client:
        for row, path in selected:
            media_dir = directory / row['media_id']
            media_dir.mkdir()
            record = {key: row[key] for key in ('media_id', 'sha256', 'license_name', 'license_url', 'source_page_url')}
            if events:
                record['historical_review'] = review_candidate(app.state, path, events, media_dir)
                (media_dir / 'review.json').write_text(json.dumps(record['historical_review'], indent=2), encoding='utf-8')
            if args.performance:
                from src.video.performance import VideoPerformance
                app.state.continuous_performance = VideoPerformance()
            exported, result = smoke(client, path, args.seconds)
            if args.performance:
                performance_path = media_dir / 'performance.json'
                performance_path.write_text(json.dumps(app.state.continuous_performance.snapshot(), indent=2), encoding='utf-8')
                record['performance_file'] = str(performance_path.relative_to(directory))
                app.state.continuous_performance = None
            if exported is not None:
                (media_dir / 'export.json').write_text(json.dumps(exported, indent=2), encoding='utf-8')
            record.update(result)
            summary.append(record)
            (directory / 'summary.json').write_text(json.dumps(summary, indent=2), encoding='utf-8')
    print(directory)
    for record in summary:
        review = record.get('historical_review', [])
        print(record['media_id'], record['outcome'], record['reason'],
              'wall seconds', record['wall_clock_seconds'], 'processed media seconds', record['latest_processed_media_seconds'],
              'model observation seconds', record['model_observation_media_seconds'],
              'historical matches', sum(item.get('model_output_match', False) for item in review), '/', len(review))
    return 0 if all(record['outcome'] == 'success' for record in summary) else 1


if __name__ == '__main__':
    raise SystemExit(main())
