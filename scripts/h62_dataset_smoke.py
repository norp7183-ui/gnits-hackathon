"""Local demonstration-only H6 smoke test and historical frame review."""
import argparse
import base64
import csv
import hashlib
import json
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

ROOT = Path(__file__).resolve().parents[1]
API = '/api/video/continuous'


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


def smoke(client, path, seconds):
    with path.open('rb') as file:
        reply = client.post(API + '?source=recorded&mode=combined&storage=permanent', content=file.read())
    reply.raise_for_status()
    session = reply.json()
    source = API + '/' + session['id']
    deadline = monotonic() + seconds
    try:
        # Real CPU initialization and decode rates vary by host. Allow both
        # scheduled models a bounded opportunity to publish before stopping.
        while monotonic() < deadline + 90:
            status = client.get(source).json()
            if not status['active']:
                break
            if monotonic() >= deadline and all(model['completed'] for model in status['models'].values()):
                break
            sleep(.15)
    finally:
        client.delete(source).raise_for_status()
    deadline = monotonic() + 60
    while monotonic() < deadline:
        status = client.get(source).json()
        settings = client.get(API + '/ledger/settings').json()
        if not status['active'] and not settings['pending']:
            break
        sleep(.1)
    if status['active'] or settings['pending'] or settings['lost_events'] or settings['storage_error']:
        raise RuntimeError(f'Source or ledger did not complete cleanly: status={status["status"]}, '
                           f'active={status["active"]}, pending={settings["pending"]}, '
                           f'lost={settings["lost_events"]}, storage_error={settings["storage_error"]}')
    reply = client.get(API + '/ledger/sessions/' + session['session_id'] + '/export')
    reply.raise_for_status()
    exported = reply.json()
    counts = Counter(event['type'] for event in exported['events'])
    if (status['status'] not in {'ended', 'stopped'} or not counts['detections'] or not counts['water_coverage']
            or counts['processing_error'] or counts['source_disconnect']):
        raise RuntimeError(f'Combined smoke failed: {status["status"]}, {dict(counts)}')
    if exported['session']['id'] != session['session_id'] or any(
            event['session_id'] != session['session_id'] or event['source'] != 'RECORDED'
            for event in exported['events']):
        raise RuntimeError('Ledger session provenance mismatch')
    return exported, dict(event_counts=dict(counts), status=status['status'], pending=settings['pending'], lost=settings['lost_events'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dataset', required=True, type=Path)
    parser.add_argument('--media', required=True, nargs='+')
    parser.add_argument('--seconds', type=int, default=20, choices=range(5, 61), metavar='5-60')
    parser.add_argument('--review-db', type=Path)
    parser.add_argument('--review-session')
    parser.add_argument('--review-sequences', nargs='+', type=int)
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
            exported, result = smoke(client, path, args.seconds)
            (media_dir / 'export.json').write_text(json.dumps(exported, indent=2), encoding='utf-8')
            record.update(result, session_id=exported['session']['id'])
            summary.append(record)
            (directory / 'summary.json').write_text(json.dumps(summary, indent=2), encoding='utf-8')
    print(directory)
    for record in summary:
        review = record.get('historical_review', [])
        print(record['media_id'], record['status'], record['event_counts'],
              'historical matches', sum(item.get('model_output_match', False) for item in review), '/', len(review))


if __name__ == '__main__':
    main()
