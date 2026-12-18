"""Bounded intelligence event storage using workspace SQLite transactions."""
import json
import base64
import logging
import os
from collections import deque
from datetime import datetime, timezone, timedelta
from queue import Queue, Empty, Full
from threading import Thread, Event, Lock, RLock
from time import monotonic
from uuid import uuid4

from src.database import DatabaseError

TTL = 900
MAX_EVENTS = 1000
MAX_SESSIONS = 16


def utc():
    return datetime.now(timezone.utc).isoformat()


class Ledger:
    def __init__(self, database):
        self.database = database
        self.retention = max(1, min(365, int(os.getenv('GUARDIAN_LEDGER_RETENTION_DAYS', '30'))))
        self.sessions = {}
        self.lock = Lock()
        self.queue = Queue(maxsize=1024)
        self.stop = Event()
        self.worker = None
        self.lost = 0
        self.error = None

    def start(self):
        if self.worker is None or not self.worker.is_alive():
            self.stop.clear()
            self.worker = Thread(target=self.write, daemon=True)
            self.worker.start()

    def close(self):
        self.stop.set()
        if self.worker is not None and self.worker.is_alive():
            self.worker.join(5)

    def prune(self):
        with self.lock:
            for key, session in list(self.sessions.items()):
                if session.ended is not None and monotonic() - session.ended >= TTL:
                    with session.lock:
                        session.events.clear()
                        session.tracks.clear()
                        session.track_times.clear()
                    del self.sessions[key]

    def create(self, source, storage, mode, evidence=False):
        self.prune()
        session = Session(self, source, storage, mode, evidence)
        with self.lock:
            while len(self.sessions) >= MAX_SESSIONS:
                self.sessions.pop(next(iter(self.sessions)))
            self.sessions[session.id] = session
        session.emit('session_started')
        return session

    def enqueue(self, meta, event):
        if meta['storage'] == 'permanent':
            try:
                self.queue.put_nowait((meta, event))
            except Full:
                self.lost += 1

    def cleanup(self):
        cutoff = (datetime.now(timezone.utc) - timedelta(days=self.retention)).isoformat()
        with self.database.transaction() as db:
            db.execute('DELETE FROM intelligence_sessions WHERE ended_at < ?', (cutoff,))

    def write(self):
        if not self.database:
            while not self.stop.wait(1):
                self.prune()
            return
        try:
            with self.database.transaction() as db:
                db.execute("UPDATE intelligence_sessions SET status='interrupted', ended_at=? WHERE ended_at IS NULL", (utc(),))
            self.cleanup()
        except DatabaseError:
            self.error = 'Ledger database unavailable'
        next_cleanup = monotonic() + 3600
        while not self.stop.is_set() or not self.queue.empty():
            self.prune()
            batch = []
            try:
                batch.append(self.queue.get(timeout=.2))
                while len(batch) < 64:
                    batch.append(self.queue.get_nowait())
            except Empty:
                pass
            if batch:
                try:
                    with self.database.transaction() as db:
                        for meta, event in batch:
                            db.execute('''INSERT INTO intelligence_sessions VALUES (?,?,?,?,?,?,?)
                                ON CONFLICT(id) DO UPDATE SET status=excluded.status, ended_at=excluded.ended_at''',
                                (meta['id'], meta['source_id'], meta['source'], meta['mode'], meta['started_at'],
                                 meta['ended_at'], meta['status']))
                            db.execute('INSERT INTO intelligence_events VALUES (?,?,?,?,?,?)',
                                (event['id'], meta['id'], event['timestamp'], event['type'], event['model'], json.dumps(event)))
                        for key in {meta['id'] for meta, _ in batch}:
                            db.execute('''DELETE FROM intelligence_events WHERE session_id=? AND id IN
                                (SELECT id FROM intelligence_events WHERE session_id=? ORDER BY timestamp DESC,id DESC LIMIT -1 OFFSET 10000)''', (key, key))
                except DatabaseError:
                    self.lost += len(batch)
                    if self.error != 'Ledger database unavailable':
                        logging.getLogger(__name__).warning('Intelligence ledger batch failed')
                    self.error = 'Ledger database unavailable'
                else:
                    self.error = None
                finally:
                    for _ in batch:
                        self.queue.task_done()
            if monotonic() >= next_cleanup:
                try:
                    self.cleanup()
                except DatabaseError:
                    self.error = 'Ledger cleanup failed'
                next_cleanup = monotonic() + 3600


class Session:
    def __init__(self, ledger, source, storage, mode, evidence=False):
        self.ledger = ledger
        self.id = uuid4().hex
        self.source_id = source.source_id
        self.source = 'WEBCAM' if source.source == 'LIVE WEBCAM' else source.source
        self.storage = storage
        self.mode = mode
        self.started_at = utc()
        self.ended_at = None
        self.ended = None
        self.status = 'starting'
        self.events = deque(maxlen=MAX_EVENTS)
        self.lock = RLock()
        self.last = {}
        self.tracks = {}
        self.track_times = {}
        self.evidence = evidence and storage == 'permanent'
        self.evidence_count = 0
        self.reported_drops = (0, 0)

    def metadata(self):
        with self.lock:
            return dict(id=self.id, source_id=self.source_id, source=self.source, storage=self.storage, mode=self.mode,
                        started_at=self.started_at, ended_at=self.ended_at, status=self.status)

    def emit(self, kind, frame=None, model=None, data=None):
        event = dict(id=uuid4().hex, session_id=self.id, source_id=self.source_id, source=self.source,
                     type=kind, timestamp=utc(), frame_id=f'{self.source_id}:{frame.sequence}' if frame else None,
                     received_utc=frame.received_utc.isoformat() if frame else None,
                     media_seconds=frame.media_seconds if frame else None, model=model, data=data or {})
        with self.lock:
            self.events.append(event)
            self.ledger.enqueue(self.metadata(), event)

    def sampled(self, key, seconds=5):
        with self.lock:
            now = monotonic()
            if now - self.last.get(key, -float('inf')) < seconds:
                return False
            self.last[key] = now
            return True

    def prediction(self, name, frame, result):
        identity = result.get('model')
        if not isinstance(identity, dict):
            identity = {'name': identity, 'sha256': result.get('model_sha256')}
        model = identity.get('name') or name
        data = dict(model_identity=identity, review_status='UNREVIEWED', origin='REAL MODEL')
        if self.evidence and self.evidence_count < 20 and len(frame.jpeg) <= 65536 and self.sampled('evidence', 30):
            self.evidence_count += 1
            self.emit('evidence', frame, model, {**data, 'encoding': 'jpeg_base64',
                      'jpeg': base64.b64encode(frame.jpeg).decode('ascii')})
        if name == 'urban':
            visible = {d['track_id']: d for d in result.get('detections', []) if d.get('track_id') is not None}
            retained = {d['track_id'] for d in result.get('retained_tracks', [])}
            for key, detection in visible.items():
                previous = self.tracks.get(key)
                now = monotonic()
                changed = previous is not None and (previous['label'] != detection['label'] or
                    abs(previous['confidence'] - detection['confidence']) >= .2)
                if previous is None or (changed and now - self.track_times[key] >= 5):
                    self.emit('track_appeared' if previous is None else 'track_changed', frame, model,
                              {**data, **detection})
                    self.track_times[key] = now
                self.tracks[key] = detection
            for key in set(self.tracks) - set(visible) - retained:
                self.emit('track_disappeared', frame, model, {**data, **self.tracks.pop(key)})
                self.track_times.pop(key, None)
            if self.sampled(name):
                self.emit('detections', frame, model, {**data, 'detections': result.get('detections', [])})
        elif name == 'water' and self.sampled(name):
            self.emit('water_coverage', frame, model, {**data, 'visible_water_percent': result.get('visible_water_percent'),
                'mask': {k: v for k, v in result.get('mask', {}).items() if k != 'data'}})
        elif name == 'classification' and self.sampled(name):
            self.emit('classification', frame, model, {**data, 'predictions': result.get('predictions', [])})

    def finish(self, status, frame, drops):
        with self.lock:
            self.status = status
            self.ended_at = utc()
            self.emit('session_ended', frame, data={'status': status, 'buffer_drops': drops[0], 'transport_drops': drops[1]})
            self.ended = monotonic()

    def report_drops(self, frame, drops):
        if drops != self.reported_drops and self.sampled('drops'):
            self.reported_drops = drops
            self.emit('dropped_frames', frame, data={'buffer_drops': drops[0], 'transport_drops': drops[1]})
