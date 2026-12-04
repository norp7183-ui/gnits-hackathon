from dataclasses import replace
from io import BytesIO

import pytest
import requests
from fastapi.testclient import TestClient
from PIL import Image
from streamlit.testing.v1 import AppTest

from frontend.media_component import MediaAPI, MediaError, Workspace, blend_water_overlay
from src.app import create_app
from src.image_analysis import ImageAnalysis, ImageLimits
from src.video_analysis import VideoAnalysis, VideoLimits
from test_image_analysis import StubClassifier, image_bytes
from test_media_jobs import TERMINAL, poll
from test_video_analysis import FakeDecoder, PAYLOAD


def button(view, label):
    return next(item for item in view.button if item.label == label)


def test_water_overlay_opacity_preserves_other_pixels():
    def pixels(image):
        stream = BytesIO()
        image.save(stream, format="PNG")
        return stream.getvalue()

    source = pixels(Image.new("RGB", (2, 1), (100, 100, 100)))
    mask = Image.new("L", (2, 1))
    mask.putpixel((1, 0), 255)
    encoded = pixels(mask)
    assert blend_water_overlay(source, encoded, 0).getpixel((1, 0)) == (100, 100, 100)
    assert blend_water_overlay(source, encoded, 50).getpixel((1, 0)) == (50, 138, 165)
    overlay = blend_water_overlay(source, encoded, 100)
    assert overlay.getpixel((0, 0)) == (100, 100, 100)
    assert overlay.getpixel((1, 0)) == (0, 175, 230)
    with pytest.raises(ValueError, match="dimensions differ"):
        blend_water_overlay(source, pixels(Image.new("L", (1, 1))), 50)


def backend_request(backend, method, url, *, timeout=None, data=None, **kwargs):
    if hasattr(data, "read"):
        data = data.read()
    return backend.request(method, url, content=data, **kwargs)


def test_workspace_real_api_and_streamlit_reruns(tmp_path, monkeypatch):
    images = ImageAnalysis(StubClassifier(), ImageLimits())
    video = VideoAnalysis(images, VideoLimits(reserve_bytes=0), tmp_path / "scratch")
    video.decoder = FakeDecoder(timestamps=(7.0, 8.05, 9.15))
    app = create_app(database_path=tmp_path / "test.db", image_analysis=images, video_analysis=video)
    submissions = []
    with TestClient(app) as backend:
        def request(method, url, **kwargs):
            if method == "POST" and "/jobs/" in url and not url.endswith("/cancel"):
                submissions.append(url.rsplit("/", 1)[-1])
            return backend_request(backend, method, url, **kwargs)

        monkeypatch.setattr(requests, "request", request)
        view = AppTest.from_file("../frontend/app.py", default_timeout=12).run()
        view.sidebar.radio[0].set_value("Video Analysis").run()
        assert not view.exception and button(view, "Submit for analysis").disabled
        button(view, "Load archive history").click().run()
        assert any("No archived analyses" in item.value for item in view.info)

        for name, payload, kind in (("test.png", image_bytes(), "image"), ("test.mp4", PAYLOAD, "video")):
            view.get("file_uploader")[0].upload(name, payload).run()
            if kind == "video":
                view.sidebar.radio[0].set_value("Dashboard").run()
                view.sidebar.radio[0].set_value("Video Analysis").run()
                assert view.session_state.media_workspace.media == payload
                assert submissions == ["image"]
            next(item for item in view.checkbox if item.label == "Archive completed result").check()
            if kind == "video":
                next(item for item in view.number_input if item.label == "Sample interval (seconds)").set_value(1.0)
            button(view, "Submit for analysis").click().run()
            assert not view.exception
            workspace = view.session_state.media_workspace
            assert workspace.job["media_type"] == kind
            assert submissions.count(kind) == 1
            poll(backend, workspace.job_url, lambda job: job["state"] in TERMINAL)
            view.run()
            button(view, "Refresh job status").click().run()
            assert workspace.result["archived"]
            assert workspace.history["items"][0]["analysis_id"] == workspace.result["result"]["analysis_id"]
            assert any("Classification result available" in item.value for item in view.success)
            view.sidebar.radio[0].set_value("Dashboard").run()
            view.sidebar.radio[0].set_value("Video Analysis").run()
            assert view.session_state.media_workspace.job["job_id"] == workspace.job["job_id"]
            assert submissions.count(kind) == 1
            if kind == "video":
                sequences = [sample["sequence"] for sample in workspace.samples]
                assert sequences == [1, 2, 3]
                assert workspace.summary["summary"]["completeness"] == "complete"
                assert workspace.summary["summary"]["ranked_samples"] == 3
                next(item for item in view.selectbox if item.label == "Video sample").set_value(2).run()
                view.sidebar.radio[0].set_value("Dashboard").run()
                view.sidebar.radio[0].set_value("Video Analysis").run()
                assert next(item for item in view.selectbox if item.label == "Video sample").value == 2
                button(view, "Start preview at selected sample").click().run()
                assert workspace.preview_start == 1
                assert any("Preview start 1 s" in item.value for item in view.caption)
                button(view, "Refresh job status").click().run()
                assert [sample["sequence"] for sample in workspace.samples] == sequences
            button(view, "Clear current workspace").click().run()
            assert view.session_state.media_workspace.job is None
            assert button(view, "Submit for analysis").disabled

        button(view, "Refresh archive history").click().run()
        chooser = next(item for item in view.selectbox if item.label == "Archived analysis")
        assert len(chooser.options) == 2
        chooser.select(chooser.options[0]).run()
        button(view, "Open archived result").click().run()
        assert view.session_state.media_workspace.history_detail["result"]["kind"] == "video_frame_classification"
        assert view.session_state.media_workspace.history_summary["classified_samples"] == 3
        assert submissions == ["image", "video"]
        assert list(video.scratch.iterdir()) == []


def test_workspace_submission_errors_outage_cancellation_and_expiry(tmp_path, monkeypatch):
    images = ImageAnalysis(StubClassifier(), ImageLimits())
    app = create_app(image_analysis=images)
    fault = None

    with TestClient(app) as backend:
        def request(method, url, **kwargs):
            if fault:
                raise requests.ConnectionError("simulated test outage")
            return backend_request(backend, method, url, **kwargs)

        monkeypatch.setattr(requests, "request", request)
        api = MediaAPI("http://127.0.0.1:8000")
        payload = dict(name="bad.png", mime="image/png", data=b"bad", archive=False, interval=2)
        workspace = Workspace()
        fault = True
        workspace.submit(api, **payload)
        assert workspace.uncertain and workspace.job is None and "No job ID was confirmed" in workspace.action_error
        fault = False
        workspace.submit(api, **payload)
        assert workspace.job is None  # A transport failure never triggers an implicit retry.
        failed = Workspace()
        failed.submit(api, **payload)
        poll(backend, failed.job_url, lambda job: job["state"] == "failed")
        failed.poll(api, force=True)
        assert failed.job["error"]["code"] == "image_format" and failed.result is None
        images.limits = replace(images.limits, timeout_seconds=4)
        assert images.slots.acquire(blocking=False)
        try:
            waiting = Workspace()
            waiting.submit(api, **dict(payload, data=image_bytes()))
            poll(backend, waiting.job_url, lambda job: job["state"] == "processing")
            fault = True
            waiting.poll(api, force=True)
            assert not waiting.expired and waiting.poll_error and waiting.backoff == 4
            fault = False
            waiting.poll(api, force=True)
            assert waiting.active and waiting.poll_error is None
            waiting.cancel(api)
            poll(backend, waiting.job_url, lambda job: job["state"] == "cancelled")
            waiting.poll(api, force=True)
            assert waiting.job["state"] == "cancelled" and not waiting.needs_poll
        finally:
            images.slots.release()
    with TestClient(app) as backend:
        waiting.poll(api, force=True)
        assert waiting.expired and not waiting.needs_poll and "restart" in waiting.poll_error


def test_workspace_deduplicates_cursor_and_paginates_history():
    class Client:
        def __init__(self):
            self.calls = []

        def call(self, path, *, params=None, **kwargs):
            self.calls.append((path, params))
            if path.endswith("/frames"):
                return {"frames": [{"sequence": 2}, {"sequence": 3}, {"sequence": 3}]}
            if path.endswith("/summary"):
                raise MediaError("unavailable", 404)
            if path.endswith("/history"):
                if params["offset"] > 10:
                    raise MediaError("unavailable", 503)
                return {"items": [{"analysis_id": "id"}], "next_offset": 10 if params["offset"] == 0 else None}
            return {"job_id": "job", "media_type": "video", "state": "processing",
                    "revision": 1, "progress": {"classified_units": 3}}

    workspace, api = Workspace(cursor=2, samples=[{"sequence": 2}]), Client()
    workspace.job = api.call("/initial")
    workspace.poll(api, force=True)
    assert next(params for path, params in api.calls if path.endswith("/frames")) == {"after_sequence": 2, "limit": 12}
    assert workspace.cursor == 3 and workspace.samples == [{"sequence": 2}, {"sequence": 3}]
    workspace.poll(api, force=True)
    assert not api.calls[-1][0].endswith("/frames")
    workspace.load_history(api, 0)
    workspace.load_history(api, workspace.history["next_offset"])
    assert workspace.history_offset == 10
    workspace.load_history(api, 20)
    assert workspace.history_offset == 10 and workspace.history_error
