"""Streamlit reference client for local environmental media analysis."""

import base64
from dataclasses import dataclass, field
from io import BytesIO
from math import ceil
from pathlib import Path
from time import monotonic
from uuid import UUID

import requests
import streamlit as st

JOBS = "/api/analysis/jobs"
HISTORY = "/api/analysis/history"
MIB = 1024 * 1024
TYPES = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
         ".mp4": "video/mp4", ".webm": "video/webm"}
ACTIVE = {"queued", "processing"}
PAGE_SIZE = 10
SAMPLE_CACHE = 120


class MediaError(Exception):
    def __init__(self, message, status=None, code=None):
        super().__init__(message)
        self.status = status
        self.code = code


class MediaAPI:
    def __init__(self, base_url):
        self.base_url = base_url.rstrip("/")

    def call(self, path, *, method="GET", params=None, body=None, mime=None, expected=200):
        try:
            response = requests.request(
                method, self.base_url + path, params=params,
                data=BytesIO(body) if body is not None and mime and mime.startswith("video/") else body,
                headers={"Content-Type": mime} if mime else None,
                timeout=(3, 185 if body is not None else 5),
            )
        except requests.RequestException as exc:
            raise MediaError("The backend connection failed or timed out.") from exc
        try:
            payload = response.json()
        except ValueError:
            payload = None
        if response.status_code != expected:
            detail = payload.get("detail") if isinstance(payload, dict) else None
            code = None
            if isinstance(detail, dict):
                code, detail = detail.get("code"), detail.get("message")
            elif isinstance(detail, list):
                detail = " ".join(item.get("msg", "") for item in detail if isinstance(item, dict))
            raise MediaError(f"HTTP {response.status_code}: {detail or response.reason or 'Request rejected'}",
                             response.status_code, code)
        if not isinstance(payload, dict):
            raise MediaError("The backend returned an unreadable response.")
        return payload


@dataclass
class Workspace:
    upload_key: int = 0
    media: bytes | None = None
    name: str = ""
    mime: str = ""
    job: dict | None = None
    cursor: int = 0
    samples: list[dict] = field(default_factory=list)
    result: dict | None = None
    expired: bool = False
    uncertain: bool = False
    action_error: str | None = None
    poll_error: str | None = None
    next_poll: float = 0
    backoff: int = 2
    preview_start: int = 0
    selected_sample: int | None = None
    history: dict | None = None
    history_offset: int = 0
    history_detail: dict | None = None
    history_summary: dict | None = None
    history_error: str | None = None
    limits: dict | None = None
    summary: dict | None = None
    model_catalog: dict | None = None
    model_error: str | None = None

    @property
    def active(self):
        return not self.expired and self.job is not None and self.job["state"] in ACTIVE

    @property
    def has_unread_samples(self):
        return (self.job is not None and self.job["media_type"] == "video" and
                self.job["progress"]["classified_units"] > self.cursor)

    @property
    def needs_poll(self):
        return not self.expired and self.job is not None and (
            self.active or self.has_unread_samples or (self.job["state"] == "completed" and self.result is None)
        )

    @property
    def job_url(self):
        return f"{JOBS}/{self.job['job_id']}"

    def select_upload(self, uploaded, image_limit=8 * MIB, video_limit=24 * MIB):
        if uploaded is None:
            return  # Widget teardown must not clear the independent preview.
        self.media, self.name, self.mime = None, "", ""
        self.action_error = None
        mime = TYPES.get(Path(uploaded.name).suffix.lower())
        limit = video_limit if mime and mime.startswith("video/") else image_limit
        if not mime or not 0 < uploaded.size <= limit:
            self.action_error = f"Choose a supported, nonempty file within the {limit / MIB:g} MiB upload limit."
            return
        self.media, self.name, self.mime = uploaded.getvalue(), uploaded.name, mime

    def submit(self, api, *, name, mime, data, archive, interval, water=False, mission_id=None):
        if self.job is not None or self.uncertain:
            return
        self.action_error = None
        kind = mime.split("/", 1)[0]
        params = {"archive": archive}
        if archive and mission_id is not None:
            params["mission_id"] = mission_id
        if kind == "video":
            params["interval_seconds"] = interval
        try:
            endpoint = ("water-video" if kind == "video" else "water") if water else kind
            job = api.call(f"{JOBS}/{endpoint}", method="POST", params=params, body=data, mime=mime, expected=202)
            try:
                UUID(job["job_id"])
                if job["media_type"] != kind or job["state"] != "queued" or not isinstance(job["progress"], dict):
                    raise ValueError
            except (KeyError, TypeError, AttributeError, ValueError) as exc:
                raise MediaError("The backend did not return a usable job receipt.") from exc
        except MediaError as exc:
            self.uncertain = exc.status is None or (exc.status >= 500 and not exc.code)
            suffix = (" No job ID was confirmed. Clear the workspace before deliberately submitting again."
                      if self.uncertain else " The upload was rejected.")
            self.action_error = str(exc) + suffix
            return
        self.job = job
        self.media, self.name, self.mime = data, name, mime

    @property
    def water_video(self):
        return (self.job is not None and self.job["media_type"] == "video"
                and (self.job.get("model") or {}).get("model_id") == "skywater-b2")

    def poll(self, api, *, force=False):
        if self.job is None or self.expired or (not force and (not self.needs_poll or monotonic() < self.next_poll)):
            return
        try:
            self.job = api.call(self.job_url)
            if self.has_unread_samples:
                page = api.call(self.job_url + "/frames", params={"after_sequence": self.cursor, "limit": 12})
                # Only apply the contiguous new prefix, including during repeated responses.
                for sample in page["frames"]:
                    sequence = sample["sequence"]
                    if sequence <= self.cursor:
                        continue
                    if sequence != self.cursor + 1:
                        raise MediaError("The video sample page was incomplete. Refresh to retry from the last sample.")
                    self.samples.append(sample)
                    self.cursor = sequence
                self.samples = self.samples[-SAMPLE_CACHE:]
            if self.job["state"] == "completed" and self.result is None:
                self.result = api.call(self.job_url + "/result")
                if self.result["archived"]:
                    self.load_history(api, 0)
            if self.job["media_type"] == "video" and not self.water_video and (self.cursor or self.result):
                if self.summary is None or self.summary["revision"] != self.job["revision"] or force:
                    self.summary = self.optional_summary(api, self.job_url + "/summary")
        except MediaError as exc:
            self.expired = exc.status == 404
            self.poll_error = ("This job expired or was lost after a backend restart. Archived results can still be searched."
                               if self.expired else f"Status update failed. {exc}")
            self.backoff = min(30, self.backoff * 2)
        else:
            self.poll_error = None
            self.backoff = 2
        self.next_poll = monotonic() + self.backoff

    def cancel(self, api):
        self.action_error = None
        try:
            self.job = api.call(self.job_url + "/cancel", method="POST")
        except MediaError as exc:
            self.action_error = f"Cancellation was not confirmed. {exc}"
        self.next_poll = 0

    def load_history(self, api, offset):
        self.history_error = None
        try:
            page = api.call(HISTORY, params={"offset": offset, "limit": PAGE_SIZE})
        except MediaError as exc:
            self.history_error = f"History unavailable. {exc}"
            return
        self.history, self.history_offset, self.history_detail = page, offset, None
        self.history_summary = None

    def load_detail(self, api, analysis_id):
        self.history_error = None
        self.history_summary = None
        try:
            self.history_detail = api.call(f"{HISTORY}/{analysis_id}")
        except MediaError as exc:
            self.history_detail = None
            self.history_error = f"Could not load that analysis. {exc}"
        else:
            if self.history_detail["result"]["kind"] == "video_frame_classification":
                self.history_summary = self.optional_summary(api, f"{HISTORY}/{analysis_id}/summary")

    @staticmethod
    def optional_summary(api, path):
        try:
            return api.call(path)
        except MediaError:
            return None


def _model(model):
    if model:
        st.caption(f"Model {model['name']} · {model['version']} · {model['execution_provider']}")


def _predictions(predictions):
    st.table([{"Rank": rank, "Label": row["label"], "Model score": f"{row['score']:.4f}"}
              for rank, row in enumerate(predictions, 1)])
    if predictions and predictions[0]["score"] < .30:
        st.caption("Low top score by a display heuristic (below 0.30). Model scores are uncalibrated.")


def _sample_label(sequence, sample):
    return f"Sample {sequence} · {sample['timestamp_seconds']:.3f} s"


def blend_water_overlay(source, mask, opacity):
    from PIL import Image

    with Image.open(BytesIO(source)) as preview, Image.open(BytesIO(mask)) as prediction:
        rgb = preview.convert("RGB")
        if rgb.size != prediction.size:
            raise ValueError("Preview and mask dimensions differ")
        alpha = prediction.convert("L").point(lambda value: round(value * opacity / 100))
        return Image.composite(Image.new("RGB", rgb.size, (0, 175, 230)), rgb, alpha)


def _water_mask(result, key):
    mask = base64.b64decode(result["mask"]["data"])
    preview = result.get("preview")
    if preview is None:
        st.image(mask, caption="White pixels indicate predicted visible water.")
        return

    opacity = st.slider("Water overlay opacity (%)", min_value=0, max_value=100, value=55, key=key)
    try:
        overlay = blend_water_overlay(base64.b64decode(preview["data"]), mask, opacity)
    except (OSError, ValueError):
        st.warning("The aligned preview could not be displayed.")
        st.image(mask, caption="White pixels indicate predicted visible water.")
    else:
        st.image(overlay, caption="Blue overlay shows predicted visible water on the source preview.")
        with st.expander("Binary water mask"):
            st.image(mask, caption="White pixels indicate predicted visible water.")


def _result(result, *, archived_detail=False):
    if result["kind"] == "water_segmentation":
        _model(result["model"])
        st.caption(f"Experimental visible-water mask · {result['total_ms'] / 1000:.2f} s inside the model adapter")
        st.caption(" ".join(result["limitations"]))
        _water_mask(result, f"media_water_opacity_{result['analysis_id']}")
        return
    if result["kind"] == "video_water_segmentation":
        _model(result["model"])
        st.caption(f"Experimental visible-water masks · {result['analyzed_frames']} samples · "
                   f"{result['total_ms'] / 1000:.2f} s · Limit {result['sample_limit']} masks")
        st.caption(" ".join(result["limitations"]))
        return
    st.caption(f"Analysis ID {result['analysis_id']} · Genuine local classification")
    _model(result["model"])
    st.caption(f"Processing took {result['total_ms'] / 1000:.2f} s inside the classifier.")
    if result.get("limitations"):
        st.caption(" ".join(result["limitations"]))
    if result["kind"] == "image_classification":
        image = result["image"]
        st.caption(f"{image['format']} · {image['width']} × {image['height']} · {image['bytes']:,} bytes")
        _predictions(result["predictions"])
    else:
        video = result["video"]
        st.caption(f"{video['container']} · {video['width']} × {video['height']} · {video['bytes']:,} bytes · "
                   f"{video['duration_seconds']:.2f} s · {result['analyzed_frames']} classified samples")
        if archived_detail:
            frames = result["frames"]
            selected = st.selectbox("Archived video sample", range(1, len(frames) + 1),
                                    format_func=lambda index: _sample_label(index, frames[index - 1]),
                                    key=f"media_history_sample_{result['analysis_id']}") if frames else None
            if selected is not None:
                _predictions(frames[selected - 1]["predictions"])


def _video_summary(summary, *, archive=False):
    if summary is None:
        st.caption("Video summary unavailable. Individual samples remain available.")
        return
    with st.expander("Archived video summary" if archive else "Sampled video summary", expanded=not archive):
        st.caption(f"{summary['completeness'].capitalize()} · {summary['classified_samples']} classified samples")
        start, end = summary["first_timestamp_seconds"], summary["last_timestamp_seconds"]
        if start is not None and end is not None:
            st.caption(f"Observed timestamps {start:.3f}–{end:.3f} s. Shares and means use ranked samples only.")
        labels = summary["first_ranked_labels"]
        if labels:
            st.table([{"First-ranked label": row["label"], "Samples": row["count"],
                       "Share of ranked samples": f"{row['fraction_of_ranked_samples']:.1%}",
                       "Mean score when first": f"{row['mean_score']:.4f}"} for row in labels])
            st.table([{"Sample": row["sample_number"], "Time (s)": f"{row['timestamp_seconds']:.3f}",
                       "Top score": f"{row['first_prediction']['score']:.4f}", "Label": row["first_prediction"]["label"]}
                      for row in summary["highest_scoring_observations"]])
        else:
            st.caption("No ranked predictions are available for these samples.")


def _history(workspace, api):
    st.subheader("Analysis history")
    st.caption("Opt-in results and metadata only. Original uploads are not archived.")
    if st.button("Load archive history" if workspace.history is None else "Refresh archive history"):
        workspace.load_history(api, workspace.history_offset)
    page = workspace.history
    if page is not None:
        controls = st.columns(2)
        next_offset = page.get("next_offset")
        if controls[0].button("Previous page", disabled=workspace.history_offset == 0):
            workspace.load_history(api, max(0, workspace.history_offset - PAGE_SIZE))
        if controls[1].button("Next page", disabled=next_offset is None):
            workspace.load_history(api, next_offset)
        items = workspace.history["items"]
        if not items:
            st.info("No archived analyses on this page.")
        else:
            entries = {item["analysis_id"]: item for item in items}

            def label(analysis_id):
                entry = entries[analysis_id]
                kind = "Image" if entry["kind"] == "image_classification" else "Video"
                return f"{kind} · {entry['recorded_at']} · {analysis_id[:8]}"

            picked = st.selectbox("Archived analysis", list(entries), index=None, format_func=label)
            if st.button("Open archived result", disabled=picked is None):
                workspace.load_detail(api, picked)
    if workspace.history_error:
        st.warning(workspace.history_error)
    if workspace.history_detail is not None:
        result = workspace.history_detail["result"]
        mission_id = workspace.history_detail["summary"].get("mission_id")
        if mission_id:
            st.caption(f"Linked mission · {mission_id}")
        _result(result, archived_detail=True)
        if result["kind"] == "video_frame_classification":
            _video_summary(workspace.history_summary, archive=True)


def _preview(workspace):
    data = workspace.media
    if data is None:
        return
    mime = workspace.mime
    st.caption(f"{workspace.name} · {mime} · {len(data):,} bytes")
    try:
        if mime.startswith("image/"):
            st.image(data)
        else:
            st.video(data, format=mime, start_time=workspace.preview_start)
            st.caption(f"Preview start {workspace.preview_start} s · Streamlit uses whole seconds and does not report playback position.")
    except (OSError, ValueError):
        st.info("This file cannot be previewed locally. The backend will validate it when submitted.")


def _job(workspace, api):
    if workspace.job is None:
        return
    auto_poll = workspace.needs_poll

    @st.fragment(run_every=2 if auto_poll else None)
    def watch():
        workspace.poll(api)
        if st.button("Refresh job status", disabled=workspace.expired):
            workspace.poll(api, force=True)
        if workspace.active and st.button("Cancel analysis", disabled=workspace.job["cancellation_requested"]):
            workspace.cancel(api)
        if workspace.action_error:
            st.warning(workspace.action_error)
        if workspace.poll_error:
            st.warning(workspace.poll_error)

        job = workspace.job
        state = "Expired" if workspace.expired else job["state"].capitalize()
        st.subheader(f"Job status · {state}")
        st.caption(f"Job ID {job['job_id']}")
        _model(job.get("model"))
        if job.get("cancellation_requested") and workspace.active:
            st.info("Cancellation requested. Waiting for the current operation to return.")
        if job.get("error"):
            error = job["error"]
            st.error(f"{error['message']} ({error['code']})")
        if job["media_type"] == "video":
            units = "sampled water masks" if workspace.water_video else "sampled predictions"
            st.write(f"Received {workspace.cursor} {units}.")
            if job["progress"]["classified_units"] > workspace.cursor:
                st.caption(f"Backend has classified {job['progress']['classified_units']} samples. More predictions are available.")
            elapsed = job["progress"].get("elapsed_seconds")
            if elapsed is not None:
                st.caption(f"Elapsed job processing · {elapsed:.1f} s")
            if workspace.active:
                st.caption("The total sample count is unknown while processing.")
            if workspace.samples:
                if workspace.expired or job["state"] in {"failed", "cancelled"}:
                    st.warning("Incomplete analysis. These are partial sampled predictions.")
                if workspace.cursor > len(workspace.samples):
                    st.caption(f"Showing the latest {len(workspace.samples)} samples. Earlier samples may be available in the completed archive.")
                samples = {sample["sequence"]: sample for sample in workspace.samples}
                key = f"media_sample_{job['job_id']}"
                sequences = list(samples)
                preferred = workspace.selected_sample if workspace.selected_sample in samples else sequences[0]

                def remember_sample():
                    workspace.selected_sample = st.session_state[key]

                chosen = st.selectbox("Video sample", sequences, index=sequences.index(preferred), key=key,
                                      format_func=lambda sequence: _sample_label(sequence, samples[sequence]),
                                      on_change=remember_sample)
                if chosen in samples:
                    sample = samples[chosen]
                    st.caption(f"Selected {_sample_label(chosen, sample)}")
                    st.caption(f"{sample['provenance'].replace('_', ' ').capitalize()} · Processed {sample['processed_at']}")
                    if workspace.water_video:
                        st.caption("Experimental mask at this sampled timestamp.")
                        _water_mask(sample, f"media_water_opacity_{job['job_id']}")
                    else:
                        _predictions(sample["predictions"])
                    if st.button("Start preview at selected sample", disabled=workspace.media is None):
                        workspace.preview_start = int(sample["timestamp_seconds"])
                        st.rerun()
        if workspace.result is not None:
            is_water = workspace.result["result"]["kind"] in {"water_segmentation", "video_water_segmentation"}
            st.success("Experimental water mask available." if is_water else "Classification result available.")
            st.caption("Archived" if workspace.result["archived"] else "Transient result")
            _result(workspace.result["result"])
        if job["media_type"] == "video" and not workspace.water_video and (workspace.samples or workspace.result):
            snapshot = workspace.summary
            _video_summary(snapshot["summary"] if snapshot and snapshot["state"] == job["state"] else None)
        if auto_poll and not workspace.needs_poll:
            st.rerun()

    watch()


def render_media_analysis(base_url):
    st.header("Video and Image Analysis")
    st.caption("Generic ImageNet baseline classification and experimental visible-water masks. Video results cover sampled timestamps only.")
    if "media_workspace" not in st.session_state:
        st.session_state.media_workspace = Workspace()
    workspace = st.session_state.media_workspace
    api = MediaAPI(base_url)
    if st.button("Check model availability"):
        workspace.model_catalog = None
        workspace.model_error = None
        try:
            workspace.model_catalog = api.call(JOBS + "/models")
        except MediaError as exc:
            workspace.model_error = f"Model discovery unavailable. {exc}"
    if workspace.model_error:
        st.warning(workspace.model_error)
    if workspace.model_catalog is not None:
        for model in workspace.model_catalog["models"]:
            name = model["descriptor"]["identity"]["name"]
            availability = model["availability"].replace("_", " ")
            experimental = " · Experimental" if model["descriptor"]["validation"] == "experimental" else ""
            st.caption(f"{name} · {availability.capitalize()}{experimental}")
            if model["message"]:
                st.caption(model["message"])
        for capability in workspace.model_catalog["planned"]:
            st.caption(f"Planned · {capability['name']}")
    if workspace.limits is None:
        try:
            workspace.limits = api.call(JOBS + "/limits")
        except MediaError:
            pass  # An older or offline backend leaves conservative local limits in place.
    limits = workspace.limits or {"image_bytes": 8 * MIB, "video_bytes": 24 * MIB}
    forget = st.checkbox("Allow clearing while this job continues in the backend", value=False) if workspace.active else False
    if st.button("Clear current workspace", disabled=workspace.active and not forget):
        st.session_state.media_workspace = Workspace(upload_key=workspace.upload_key + 1, limits=workspace.limits,
                                                     history=workspace.history, history_offset=workspace.history_offset)
        st.rerun()
    if workspace.job is None:
        upload_key = f"media_upload_{workspace.upload_key}"
        st.file_uploader("Upload an image or prerecorded video", type=[suffix[1:] for suffix in TYPES],
                         max_upload_size=ceil(max(limits["image_bytes"], limits["video_bytes"]) / MIB), key=upload_key,
                         help="Use Clear current workspace to remove the retained preview.",
                         on_change=lambda: workspace.select_upload(st.session_state[upload_key],
                                                                   limits["image_bytes"], limits["video_bytes"]))
        st.caption(f"Upload limits · Images {limits['image_bytes'] / MIB:g} MiB · Videos {limits['video_bytes'] / MIB:g} MiB")
        allowed = workspace.media is not None
        archive = st.checkbox("Archive completed result", key=f"media_archive_{workspace.upload_key}")
        mission_id = None
        if archive and allowed:
            try:
                registry = api.call("/api/missions")
            except MediaError as exc:
                st.caption(f"Mission selection unavailable. {exc}")
            else:
                labels = {row["mission_id"]: f"{row['name']} · {row['mission_id']}" for row in registry["missions"]}
                if labels:
                    mission_id = st.selectbox("Link archived classification to a mission", list(labels), index=None,
                                              format_func=labels.__getitem__, key=f"media_mission_{workspace.upload_key}")
        interval = 2.0
        if workspace.mime.startswith("video/"):
            interval = st.number_input("Sample interval (seconds)", min_value=.25, max_value=15.0, value=2.0,
                                       step=.25, key=f"media_interval_{workspace.upload_key}",
                                       help="Use 5 s for a quick scan, 2 s for standard review, or 1 s for denser sampling.")
        if st.button("Submit for analysis", disabled=not allowed or workspace.uncertain):
            workspace.submit(api, name=workspace.name, mime=workspace.mime, data=workspace.media,
                             archive=archive, interval=interval, mission_id=mission_id)
            if workspace.job is not None:
                st.rerun()
        if allowed:
            st.caption("Experimental water masks are transient. The archive option applies to classification.")
            is_video = workspace.mime.startswith("video/")
            if is_video:
                st.caption(f"Water analysis uses at most {limits.get('water_video_samples', 8)} sampled timestamps.")
            action = "Generate experimental video water masks" if is_video else "Generate experimental water mask"
            if st.button(action, disabled=workspace.uncertain):
                workspace.submit(api, name=workspace.name, mime=workspace.mime, data=workspace.media,
                                 archive=False, interval=interval, water=True)
                if workspace.job is not None:
                    st.rerun()
        if workspace.action_error:
            st.error(workspace.action_error)
    _preview(workspace)
    _job(workspace, api)
    _history(workspace, api)
