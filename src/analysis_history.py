"""Durable Phase 8D metadata and immutable result snapshots."""

from datetime import datetime, timezone
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, TypeAdapter

from src.database import DatabaseError, SQLiteWorkspace
from src.image_analysis import AnalysisError, ImageResult, ModelInfo, Prediction
from src.video_analysis import LabelFrequency, VideoResult

Kind = Literal["image_classification", "video_frame_classification"]
Result = Annotated[ImageResult | VideoResult, Field(discriminator="kind")]
RESULT = TypeAdapter(Result)


class AnalysisSummary(BaseModel):
    analysis_id: UUID
    mission_id: str | None
    recorded_at: datetime
    media_sha256: str
    kind: Kind
    schema_version: Literal[1] = 1
    is_simulated: Literal[False] = False
    model: ModelInfo
    width: int
    height: int
    upload_bytes: int
    processing_ms: float
    top_prediction: Prediction | None = None
    sampled_frames: int | None = None
    top_label_summary: list[LabelFrequency] | None = None


class AnalysisEntry(BaseModel):
    summary: AnalysisSummary
    result: Result


class AnalysisPage(BaseModel):
    items: list[AnalysisSummary]
    next_offset: int | None


class AnalysisArchive:
    def __init__(self, database: SQLiteWorkspace):
        self.database = database

    def save(self, result: Result, digest: str, mission_id: str | None) -> None:
        with self.database.transaction() as db:
            if mission_id is not None and not db.execute(
                "SELECT 1 FROM missions WHERE id=?", (mission_id,),
            ).fetchone():
                raise AnalysisError(404, "analysis_mission", "The requested analysis mission does not exist.")
            db.execute(
                """INSERT INTO analysis_history(id, mission_id, recorded_at, media_sha256, kind, schema_version, payload)
                    VALUES (?, ?, ?, ?, ?, 1, ?)""",
                (str(result.analysis_id), mission_id, datetime.now(timezone.utc).isoformat(timespec="microseconds"),
                 digest, result.kind, result.model_dump_json()),
            )

    @staticmethod
    def _entry(row) -> AnalysisEntry:
        if row["schema_version"] != 1:
            raise DatabaseError("An analysis record uses an unsupported schema version.")
        try:
            result = RESULT.validate_json(row["payload"])
        except ValueError as exc:
            raise DatabaseError("An analysis record could not be read.") from exc
        if str(result.analysis_id) != row["id"] or result.kind != row["kind"]:
            raise DatabaseError("An analysis record contains inconsistent metadata.")
        if isinstance(result, ImageResult):
            metadata = result.image
            stats = {"top_prediction": next(iter(result.predictions), None)}
        else:
            metadata = result.video
            stats = {"sampled_frames": result.sampled_frames, "top_label_summary": result.top_label_summary}
        return AnalysisEntry(summary=AnalysisSummary(
            analysis_id=result.analysis_id, mission_id=row["mission_id"], recorded_at=row["recorded_at"],
            media_sha256=row["media_sha256"], kind=result.kind, model=result.model, width=metadata.width,
            height=metadata.height, upload_bytes=metadata.bytes, processing_ms=result.total_ms, **stats,
        ), result=result)

    def get(self, analysis_id: UUID) -> AnalysisEntry:
        with self.database.transaction(write=False) as db:
            row = db.execute("SELECT * FROM analysis_history WHERE id=?", (str(analysis_id),)).fetchone()
        if row is None:
            raise AnalysisError(404, "analysis_not_found", "No saved analysis has this identifier.")
        return self._entry(row)

    def list(self, kind: Kind | None, mission_id: str | None, offset: int, limit: int) -> AnalysisPage:
        with self.database.transaction(write=False) as db:
            rows = db.execute(
                """SELECT * FROM analysis_history
                   WHERE (? IS NULL OR kind=?) AND (? IS NULL OR mission_id=?)
                   ORDER BY recorded_at DESC, id DESC LIMIT ? OFFSET ?""",
                (kind, kind, mission_id, mission_id, limit + 1, offset),
            ).fetchall()
        return AnalysisPage(items=[self._entry(row).summary for row in rows[:limit]],
                            next_offset=offset + limit if len(rows) > limit else None)


def requested_archive(request, archive: bool, mission_id: str | None) -> AnalysisArchive | None:
    if mission_id is not None and not archive:
        raise AnalysisError(400, "analysis_archive_required", "Use archive=true to associate an analysis with a mission.")
    store = request.app.state.analysis_archive
    if archive and store is None:
        raise AnalysisError(503, "analysis_archive_unavailable", "Analysis history requires SQLite mode.")
    return store if archive else None
