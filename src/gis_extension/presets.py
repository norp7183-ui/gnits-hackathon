"""Versioned fictional record-review demonstrations."""

from src.gis_extension.models import Preset, TaskCreate

PRESETS = (
    Preset(id="desk-review", version=1, title="Desk review", items=[
        TaskCreate(title="Review sample log", description="Read the fictional record."),
    ]),
    Preset(id="review-handoff", version=1, title="Review handoff", items=[
        TaskCreate(title="Review sample notes"),
        TaskCreate(title="Prepare a fictional handoff"),
    ]),
)
