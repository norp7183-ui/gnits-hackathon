# Backup frontend interaction register

Chrome verification used isolated loopback services and SQLite with browser egress blocked. Live panels report loading, empty and failed requests, show the refreshed records after successful mutations and preserve backend validation messages. Design-only actions are inert. The GIS shell remains visible as reference artwork with a separate live geographic panel.

| Screen | Visible live actions and dependencies | Chrome evidence and boundaries |
| --- | --- | --- |
| Overview | Summary, connectivity and navigation via health and shared APIs | Loaded and navigated all canonical screens |
| Geospatial Intelligence | Validate and save GeoJSON with mission and geospatial APIs | Invalid and valid polygon checks passed. Interactive drawing and vertex editing are available in Streamlit |
| Mission Management | Create, view, edit, transition and confirm deletion via missions API | Required fields, create and edit passed. Transition and deletion not individually exercised in Stitch |
| Virtual UAV Fleet | List, create, rename and confirm removal via fleet API | Add and rename passed. Removal not individually exercised |
| Simulation Playback | Configure from authored coverage bindings, display telemetry, set speed and control clock via simulation API | Configure, start, pause, stop and reset passed. Resume and speed not individually exercised |
| Fictional Coverage Workspace | View authored regions, associate a virtual UAV and save or clear binding via coverage and coordination APIs | Assignment and binding passed. Manual unassignment remains in Streamlit |
| Safety and Alerts | Browse and inspect scripted demonstration results via safety API | Detail verified from an API-seeded fictional restoration event. Starting walkthroughs remains in Streamlit |
| Incident Records | List, inspect, acknowledge and resolve via incident API | Scripted row, detail and both transitions passed |
| Image Analysis | Upload, poll or cancel and optionally archive classification via jobs API | Genuine still inference and archive passed |
| Video Analysis | Upload, poll progressive results, choose timestamp and cancel via jobs API | Genuine video, cancellation and empty scratch passed |
| Environmental Study | Run experimental water segmentation, select sample and change mask opacity via jobs API | Genuine water mask, timestamp seek and visible opacity change passed |
| Analysis History | Refresh, list and open persisted classification details via history API | Newly archived classification and detail opened |
| System Health and Settings | Refresh readiness and dependency diagnostics via health and model readiness APIs | Backend outage and return verified with isolated persisted data |

Additional acceptance remains for continuous playback alignment, mission-linked archive selection in Stitch, extensive small-screen checks, and the individual controls identified above.
