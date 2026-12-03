from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import datetime
from threading import Event
from time import monotonic, sleep
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient

import src.media_jobs as media_jobs
from src.app import create_app
from src.image_analysis import AnalysisError, ImageAnalysis, ImageLimits, SqueezeNet
from src.video_analysis import VideoAnalysis, VideoLimits, VideoResult
from test_image_analysis import StubClassifier, image_bytes
from test_video_analysis import FakeDecoder, HEADERS, PAYLOAD

ROOT = "/api/analysis/jobs"
PNG = {"content-type": "image/png"}
TERMINAL = {"completed", "failed", "cancelled"}


def poll(client, url, condition):
    deadline = monotonic() + 5
    while monotonic() < deadline:
        response = client.get(url)
        assert response.status_code == 200
        data = response.json()
        if condition(data):
            return data
        sleep(.01)
    pytest.fail(f"Job did not reach the expected state: {data}")


def submit(client, kind="image", **params):
    response = client.post(f"{ROOT}/{kind}", params=params,
                           content=image_bytes() if kind == "image" else PAYLOAD,
                           headers=PNG if kind == "image" else HEADERS)
    assert response.status_code == 202, response.text
    state = response.json()
    url = f"{ROOT}/{state['job_id']}"
    assert response.headers["Location"] == url
    assert state["state"] == "queued" and state["started_at"] is None and state["revision"] == 0
    return url


@pytest.fixture
def app(tmp_path):
    images = ImageAnalysis(StubClassifier(), ImageLimits())
    video = VideoAnalysis(images, VideoLimits(reserve_bytes=0), tmp_path / "scratch")
    video.decoder = FakeDecoder()
    return create_app(database_path=tmp_path / "analysis.db", image_analysis=images, video_analysis=video)


@pytest.mark.parametrize("kind", ["image", "video"])
def test_analysis_progress_result_sync_and_archive_compatibility(app, kind):
    with TestClient(app) as client:
        params = {"interval_seconds": 1} if kind == "video" else {}
        url = submit(client, kind, archive=True, **params)
        done = poll(client, url, lambda data: data["state"] in TERMINAL)
        assert done["state"] == "completed" and done["progress"]["stage"] == "finished"
        created, started, finished, updated = (datetime.fromisoformat(done[key]) for key in (
            "created_at", "started_at", "finished_at", "updated_at",
        ))
        assert created <= started <= finished == updated
        assert done["progress"]["classified_units"] == done["progress"]["total_units"] == (1 if kind == "image" else 3)
        envelope = client.get(url + "/result").json()
        assert envelope["job_id"] == done["job_id"] and envelope["archived"]
        result = envelope["result"]
        assert result["is_simulated"] is False and done["model"] == result["model"]
        history = "/api/analysis/history"
        assert client.get(f"{history}/{result['analysis_id']}").json()["result"] == result
        for _ in range(2):
            assert client.get(url + "/result").json() == envelope
        assert len(client.get(history).json()["items"]) == 1
        assert client.post(url + "/cancel").json() == done
        assert done["progress"]["elapsed_seconds"] >= 0
        if kind == "video":
            assert [row["timestamp_seconds"] for row in result["frames"]] == [0, 1.05, 2.15]
            page = client.get(url + "/frames").json()
            assert page["state"] == "completed" and page["revision"] == done["revision"]
            assert [{key: frame[key] for key in ("timestamp_seconds", "predictions")} for frame in page["frames"]] == result["frames"]
            assert list(app.state.video_analysis.scratch.iterdir()) == []
            summary = client.get(url + "/summary").json()
            assert summary["state"] == "completed" and summary["revision"] == done["revision"]
            assert summary["summary"] == client.get(f"{history}/{result['analysis_id']}/summary").json()
            assert summary["summary"]["classified_samples"] == 3
        else:
            assert client.get(url + "/summary").status_code == 409
            assert client.get(f"{history}/{result['analysis_id']}/summary").status_code == 409
        synchronous = client.post(f"/api/{'images' if kind == 'image' else 'video'}/classify", params=params,
                                  content=image_bytes() if kind == "image" else PAYLOAD,
                                  headers=PNG if kind == "image" else HEADERS)
        assert synchronous.status_code == 200
        assert synchronous.json().keys() == result.keys()
        assert synchronous.json()["kind"] == result["kind"]


def test_invalid_failures_and_missing_model(app, tmp_path, monkeypatch):
    with TestClient(app) as client:
        limits = client.get(ROOT + "/limits").json()
        assert limits["video_bytes"] == 80 * 1024 * 1024 and limits["video_samples"] == 32
        assert client.get(ROOT + "/bad").status_code == 422
        assert client.get(f"{ROOT}/{uuid4()}").json()["detail"]["code"] == "job_not_found"
        assert client.post(ROOT + "/image", content=b"").status_code == 415
        assert client.post(ROOT + "/image", content=b"", headers=PNG).status_code == 400
        assert client.post(ROOT + "/video?interval_seconds=nan", content=PAYLOAD, headers=HEADERS).status_code == 422
        video = app.state.video_analysis
        video.limits = replace(video.limits, scratch_bytes=20)
        assert client.post(ROOT + "/video", content=iter((PAYLOAD[:15], PAYLOAD[15:])), headers=HEADERS).status_code == 413
        assert list(video.scratch.iterdir()) == []
        video.limits = replace(video.limits, scratch_bytes=80, reserve_bytes=10**16)
        assert client.post(ROOT + "/video", content=PAYLOAD, headers=HEADERS).status_code == 507
        video.limits = replace(video.limits, reserve_bytes=0)
        video.decoder = FakeDecoder(fail=True)
        url = submit(client, "video")
        state = poll(client, url, lambda row: row["state"] == "failed")
        assert state["error"]["code"] == "video_decode" and client.get(url + "/result").status_code == 409
        assert list(video.scratch.iterdir()) == []
        app.state.image_analysis.model = SqueezeNet(tmp_path / "missing")
        discovered = client.get(ROOT + "/models").json()
        assert discovered["default_model_id"] == "squeezenet-1.1"
        assert discovered["models"][0]["availability"] == "missing_assets"
        assert {row["task"] for row in discovered["planned"]} == {"classification", "segmentation"}
        assert discovered["models"][0]["descriptor"]["output_schema"] == "ranked_classification_v1"
        assert discovered["planned"][1]["output_schema"] == "semantic_segmentation_v1"
        assert str(tmp_path) not in str(discovered)
        url = submit(client)
        state = poll(client, url, lambda row: row["state"] == "failed")
        assert state["error"]["code"] == "model_missing" and state["model"]["name"] == "SqueezeNet 1.1"
        (app.state.image_analysis.model.directory).mkdir()
        (app.state.image_analysis.model.directory / "squeezenet1.1-7.onnx").write_bytes(b"bad")
        assert client.get(ROOT + "/models").json()["models"][0]["availability"] == "corrupt_assets"

        def missing_runtime():
            raise AnalysisError(503, "vision_dependencies", "The required CPU execution provider is unavailable.")

        monkeypatch.setattr(app.state.image_analysis.model, "ready", missing_runtime)
        assert client.get(ROOT + "/models").json()["models"][0]["availability"] == "unsupported_runtime"


def test_concurrent_admission_queued_cancellation_and_shutdown(app):
    images = app.state.image_analysis
    assert images.slots.acquire(blocking=False)
    try:
        with TestClient(app) as client:
            with ThreadPoolExecutor(max_workers=5) as pool:
                responses = list(pool.map(lambda _: client.post(ROOT + "/image", content=image_bytes(), headers=PNG), range(5)))
            assert sorted(r.status_code for r in responses) == [202, 202, 202, 429, 429]
            assert all(r.headers["Retry-After"] == "2" for r in responses if r.status_code == 429)
            urls = [r.headers["Location"] for r in responses if r.status_code == 202]
            active = next(url for url in urls if client.get(url).json()["state"] == "processing")
            queued = next(url for url in urls if url != active)
            assert client.get(active + "/result").status_code == 409
            assert client.post(queued + "/cancel").json()["state"] == "cancelled"
            video = submit(client, "video")
            assert client.get(video).json()["state"] == "queued"
            assert list(app.state.video_analysis.scratch.iterdir())
            response = client.post("/api/video/classify", content=PAYLOAD, headers=HEADERS)
            assert response.status_code == 429
        assert list(app.state.video_analysis.scratch.iterdir()) == []
        with TestClient(app) as client:
            assert all(client.get(url).status_code == 404 for url in (*urls, video))
    finally:
        images.slots.release()


def test_video_progress_and_cancellation_wait_for_native_call(app, monkeypatch):
    gate, entered = Event(), Event()
    original = app.state.image_analysis.model.predict
    calls = 0

    def predict(tensor, top_k):
        nonlocal calls
        calls += 1
        if calls == 2:
            entered.set()
            assert gate.wait(5)
        return original(tensor, top_k)

    monkeypatch.setattr(app.state.image_analysis.model, "predict", predict)
    with TestClient(app) as client:
        url = submit(client, "video", interval_seconds=1, archive=True)
        try:
            assert entered.wait(5)
            before = client.get(url).json()
            assert before["progress"]["classified_units"] == 1 and before["progress"]["total_units"] is None
            assert before["progress"]["elapsed_seconds"] >= 0
            assert client.get(url + "/summary").json()["summary"]["completeness"] == "partial"
            page = client.get(url + "/frames").json()
            assert page["state"] == "processing" and page["total_available"] == 1
            cancelled = client.post(url + "/cancel").json()
            assert cancelled["state"] == "processing" and cancelled["cancellation_requested"]
            assert cancelled["revision"] > before["revision"]
            assert list(app.state.video_analysis.scratch.iterdir())
        finally:
            gate.set()
        end = poll(client, url, lambda row: row["state"] in TERMINAL)
        assert end["state"] == "cancelled" and end["progress"]["classified_units"] == 1
        retained = client.get(url + "/frames").json()
        assert retained["state"] == "cancelled" and retained["frames"] == page["frames"]
        incomplete = client.get(url + "/summary").json()["summary"]
        assert incomplete["completeness"] == "incomplete" and incomplete["classified_samples"] == 1
        assert client.get(url + "/result").status_code == 409
        assert list(app.state.video_analysis.scratch.iterdir()) == []
        assert client.get("/api/analysis/history").json()["items"] == []


def test_job_timeout_and_terminal_retention(app):
    images = app.state.image_analysis
    images.limits = replace(images.limits, timeout_seconds=.15)
    app.state.media_jobs.retention = 1
    assert images.slots.acquire(blocking=False)
    try:
        with TestClient(app) as client:
            first = submit(client)
            done = poll(client, first, lambda row: row["state"] == "failed")
            assert done["error"]["code"] == "job_timeout"
            second = submit(client)
            poll(client, second, lambda row: row["state"] == "failed")
            assert client.get(first).status_code == 404
    finally:
        images.slots.release()


def test_archive_commit_boundary_and_rollback(app, monkeypatch):
    archive = app.state.analysis_archive
    original = archive.save
    entered, proceed = Event(), Event()

    def save(*args):
        entered.set()
        assert proceed.wait(5)
        original(*args)

    monkeypatch.setattr(archive, "save", save)
    with TestClient(app) as client:
        url = submit(client, archive=True)
        try:
            assert entered.wait(5)
            assert client.get(url).json()["progress"]["stage"] == "archiving"
            response = client.post(url + "/cancel")
            assert response.status_code == 409 and response.json()["detail"]["code"] == "job_committing"
        finally:
            proceed.set()
        poll(client, url, lambda row: row["state"] == "completed")
        with archive.database.transaction() as db:
            db.execute("""CREATE TRIGGER fail_archive BEFORE INSERT ON analysis_history
                          BEGIN SELECT RAISE(ABORT, 'test rollback'); END""")
        failed = submit(client, archive=True)
        state = poll(client, failed, lambda row: row["state"] == "failed")
        assert state["error"]["code"] == "job_archive"
        assert len(client.get("/api/analysis/history").json()["items"]) == 1


def test_progressive_incremental_polling_and_independent_snapshots(app, monkeypatch):
    video = app.state.video_analysis
    original_classify = video.classify
    ready, advance = Event(), Event()
    published = []
    callbacks = []

    def classify(*args, on_frame, **kwargs):
        callbacks.append(on_frame)

        def gate(frame, model):
            on_frame(frame, model)
            published.append(frame.timestamp_seconds)
            if len(published) == 2:
                ready.set()
                assert advance.wait(5)
        return original_classify(*args, on_frame=gate, **kwargs)

    monkeypatch.setattr(video, "classify", classify)
    with TestClient(app) as client:
        url = submit(client, "video", interval_seconds=1)
        try:
            assert ready.wait(5)
            assert client.get(url + "/result").status_code == 409
            with ThreadPoolExecutor(max_workers=4) as pool:
                pages = list(pool.map(lambda _: client.get(url + "/frames?limit=1").json(), range(4)))
            first = pages[0]
            assert all(page == first for page in pages)
            status = client.get(url).json()
            assert first["state"] == "processing" and first["revision"] == status["revision"]
            assert first["total_available"] == status["progress"]["classified_units"] == 2
            assert first["next_after_sequence"] == 1 and first["has_more"]
            second = client.get(url + "/frames?after_sequence=1").json()
            assert second["next_after_sequence"] == 2 and not second["has_more"]
            empty = client.get(url + "/frames?after_sequence=2").json()
            assert empty["frames"] == [] and empty["next_after_sequence"] == 2
            assert client.get(url + "/frames?after_sequence=3").json()["detail"]["code"] == "job_cursor_ahead"
            samples = first["frames"] + second["frames"]
            assert [frame["sequence"] for frame in samples] == [1, 2]
            assert [frame["timestamp_seconds"] for frame in samples] == [0, 1.05]
            assert all(datetime.fromisoformat(frame["processed_at"]).tzinfo is not None for frame in samples)
            assert all(frame["job_id"] == status["job_id"] and frame["provenance"] == "sampled_video_classification"
                       and not frame["is_simulated"] for frame in samples)
            read = app.state.media_jobs.frames(UUID(status["job_id"]), 0, 1)
            read.frames[0].predictions[0].label = "mutated caller copy"
            assert client.get(url + "/frames?limit=1").json() == first
        finally:
            advance.set()
        poll(client, url, lambda row: row["state"] == "completed")
        last = client.get(url + "/frames?after_sequence=2").json()
        result = VideoResult.model_validate(client.get(url + "/result").json()["result"])
        callbacks[0](result.frames[-1], result.model)
        assert client.get(url + "/frames?after_sequence=2").json() == last
        assert last["frames"][0]["sequence"] == 3 and last["total_available"] == 3
        assert published == [0, 1.05, 2.15]


def test_empty_frames_invalid_parameters_and_retention(app, monkeypatch):
    images = app.state.image_analysis
    assert images.slots.acquire(blocking=False)
    released = False
    try:
        with TestClient(app) as client:
            url = submit(client, "video")
            empty = client.get(url + "/frames").json()
            assert empty["total_available"] == 0 and empty["next_after_sequence"] == 0 and empty["frames"] == []
            for query in ("?after_sequence=-1", "?after_sequence=abc", "?limit=0", "?limit=51"):
                assert client.get(url + "/frames" + query).status_code == 422
            assert client.get(ROOT + "/invalid/frames").status_code == 422
            assert client.get(f"{ROOT}/{uuid4()}/frames").status_code == 404
            image = submit(client)
            assert client.get(image + "/frames").json()["detail"]["code"] == "job_not_video"
            images.slots.release()
            released = True
            poll(client, url, lambda row: row["state"] == "completed")
            poll(client, image, lambda row: row["state"] == "completed")
            now = monotonic()
            monkeypatch.setattr(media_jobs, "monotonic", lambda: now + app.state.media_jobs.ttl + 1)
            assert client.get(url + "/frames").status_code == 404
            assert client.get(url + "/result").status_code == 404
    finally:
        if not released:
            images.slots.release()


def test_failure_after_partial_samples_keeps_only_evidence(app):
    app.state.video_analysis.decoder = FakeDecoder(timestamps=(7.0, 8.05, None))
    with TestClient(app) as client:
        url = submit(client, "video", interval_seconds=1, archive=True)
        status = poll(client, url, lambda row: row["state"] == "failed")
        page = client.get(url + "/frames").json()
        assert page["state"] == "failed" and page["revision"] == status["revision"]
        assert status["error"]["code"] == "video_timestamp"
        assert page["total_available"] == status["progress"]["classified_units"] == 2
        assert status["progress"]["total_units"] is None
        assert [frame["timestamp_seconds"] for frame in page["frames"]] == [0, 1.05]
        assert client.get(url + "/result").status_code == 409
        assert client.get("/api/analysis/history").json()["items"] == []
        assert list(app.state.video_analysis.scratch.iterdir()) == []
