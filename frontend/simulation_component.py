"""Reference controls and shared-clock views for fictional simulation sessions."""

from urllib.parse import urlencode
from uuid import uuid4

import streamlit as st

from frontend.map_component import draw_coverage_diagram
from frontend.selection import distinct_labels, remembered_selectbox

SIM = "/api/simulation"


def title(value):
    return value.replace("_", " ").capitalize()


def write(fetch, path, payload, message, *, method="POST"):
    _, error = fetch(path, method=method, payload=payload)
    if error:
        st.error(error)
        return False
    st.session_state["simulation_notice"] = message
    return True


def telemetry(snapshot, board):
    state = snapshot["state"]
    clock = state["clock"]
    coverage = snapshot["coverage"]
    st.subheader(f"[SIM] Playback · {title(state['status'])}")
    st.caption(f"Epoch {state['epoch']} · {clock['speed']:g}× · {clock['timestamp']}")
    head = st.columns(3)
    head[0].metric("[SIM] Elapsed", f"{clock['elapsed_seconds']:.2f} / {clock['duration_seconds']:g} s")
    head[1].metric("[SIM] Scripted coverage", f"{coverage['coverage_percent']:g}%")
    head[2].metric("[SIM] Regions visited", f"{coverage['visited']} / {len(coverage['regions'])}")
    st.progress(coverage["coverage_percent"] / 100)
    names = {item["uav_id"]: item["display_name"] for item in board["uavs"]}
    samples = snapshot["telemetry"]["uavs"]
    regions = {item["region_id"]: item for item in coverage["regions"]}
    draw_coverage_diagram([
        {**region, "visited": regions[region["region_id"]]["visited"],
         "association": regions[region["region_id"]]["uav_id"]}
        for region in board["regions"] if region["region_id"] in regions
    ], tracks=snapshot["movement"]["tracks"])
    st.caption("[SIM] Dots and trails show authored diagram positions. Visited regions count equally in scripted progress.")
    st.caption("Battery percentages are authored samples. Battery warnings and link changes follow the fictional incident ledger.")
    st.dataframe([
        {"Virtual UAV": names.get(row["uav_id"], row["uav_id"]), "Region": row["region_id"],
         "Sample (s)": row["elapsed_seconds"], "Battery": f"{row['battery_percent']}%",
         "Battery warning": title(row["battery_warning"]) if row.get("battery_warning") else "—",
         "Link": title(row.get("communication", "available")),
         "Position": "Uncertain" if row.get("position_uncertain") else "Nominal",
         "Sensor": "Unavailable" if row.get("sensor_unavailable") else "Available",
         "Maintenance": "Required" if row.get("maintenance_required") else "Clear",
         "System fault": "Active" if row.get("system_fault") else "Clear", "Activity": row["activity"]}
        for row in samples
    ], hide_index=True)
    return distinct_labels(names)


def playback_controls(fetch, path, state):
    allowed = state["allowed_actions"]
    key = f"{state['session_id']}_{state['epoch']}"
    st.subheader("[SIM] Playback controls")
    for column, action in zip(st.columns(4), ("start", "pause", "resume", "stop"), strict=True):
        if column.button(title(action), disabled=action not in allowed, key=f"sim_{action}_{key}"):
            if write(fetch, path + "/controls", {"action": action}, f"[SIM] {title(action)} applied."):
                st.rerun()
    with st.expander("Speed and reset"):
        with st.form(f"sim_speed_{key}"):
            speed = st.number_input("Playback speed", min_value=.25, max_value=4.0, step=.25,
                                    value=float(state["clock"]["speed"]))
            if st.form_submit_button("Set playback speed"):
                if write(fetch, path + "/speed", {"speed": speed}, "[SIM] Playback speed updated.", method="PUT"):
                    st.rerun()
        confirm = st.checkbox("Confirm reset of this playback epoch", key=f"sim_reset_confirm_{key}")
        if st.button("Reset playback", disabled="reset" not in allowed or not confirm, key=f"sim_reset_{key}"):
            if write(fetch, path + "/controls", {"action": "reset"}, "[SIM] New playback epoch ready."):
                st.rerun()


def incident_controls(fetch, path, state, names, records):
    key = f"{state['session_id']}_{state['epoch']}"
    incident_ids = {row["incident_id"]: row for row in records}
    status = state["status"]
    def label(key):
        row = incident_ids[key]
        target = names.get(row["uav_id"], row["uav_id"]) if row["uav_id"] else "Session"
        return f"{title(row['category'])} · {target} · {row['occurrence']['elapsed_seconds']:.2f} s"

    if incident_ids:
        st.dataframe([
            {"Incident": title(row["category"]), "Virtual UAV": names.get(row["uav_id"], row["uav_id"]) or "Session",
             "Severity": title(row["severity"]), "State": title(row["status"]), "Source": title(row["source"]),
             "Occurred (SIM UTC)": row["occurrence"]["timestamp"],
             "Acknowledged": (row["acknowledgement"] or {}).get("timestamp"),
             "Resolved": (row["resolution"] or {}).get("timestamp")}
            for row in records
        ], hide_index=True)
    else:
        st.info("No incidents in this playback epoch.")
    selected = remembered_selectbox("Incident to review", list(incident_ids), key=f"sim_incident_{key}", format_func=label)
    incident = incident_ids.get(selected)
    if incident:
        st.caption(f"[SIM] {label(selected)} · {title(incident['severity'])} · {title(incident['status'])} · "
                   f"{incident['occurrence']['timestamp']}")
        incident_path = f"{path}/incidents/{selected}"
        for col, action, required in zip(st.columns(2), ("acknowledge", "resolve"), ("active", "acknowledged"), strict=True):
            if col.button(f"{title(action)} incident", disabled=incident["status"] != required, key=f"sim_{action}_{selected}"):
                if write(fetch, f"{incident_path}/{action}", None, f"[SIM] Incident {action} action saved."):
                    st.rerun()
        review, error = fetch(incident_path + "/safety")
        if error:
            st.warning(error)
        elif review["incident"]["epoch"] == state["epoch"]:
            presets = {item["preset_id"]: item for item in review["advisories"]}
            with st.expander("Safety walkthrough for the selected incident", expanded=True):
                preset = remembered_selectbox("Fictional safety preset", list(presets), key=f"sim_preset_{selected}",
                                                format_func=title)
                if preset:
                    st.caption(presets[preset]["advisory"])
                existing = review["demonstrations"]
                disabled = (preset is None or incident["status"] == "resolved" or status not in {"running", "paused"}
                            or any(item["preset_id"] == preset or item["status"] == "running" for item in existing))
                confirm = st.checkbox("Confirm fictional walkthrough", key=f"sim_safety_confirm_{selected}")
                if st.button("Start safety walkthrough", disabled=disabled or not confirm, key=f"sim_safety_{selected}"):
                    payload = {"epoch": state["epoch"], "incident_id": selected, "preset_id": preset}
                    if write(fetch, path + "/safety", payload, "[SIM] Safety walkthrough started."):
                        st.rerun()

    with st.expander("Add a fictional warning"):
        if status not in {"running", "paused"}:
            st.caption("Start or pause playback to add a fictional warning.")
            return
        presets, error = fetch(SIM + "/safety/presets")
        if error:
            st.warning(error)
            return
        categories = sorted({category for item in presets for category in item["categories"]})
        participants = [item["uav_id"] for item in state["participants"]]
        with st.form(f"sim_inject_{key}"):
            category = st.selectbox("Warning category", categories, index=None, format_func=title)
            target = st.selectbox("Warning target", [None, *participants],
                                  format_func=lambda value: names.get(value, value) if value else "Entire session")
            submitted = st.form_submit_button("Record fictional warning")
        if submitted:
            if category is None:
                st.warning("Select a warning category.")
                return
            fingerprint = (key, category, target)
            pending = st.session_state.get("simulation_pending_warning")
            request_id = pending[1] if pending and pending[0] == fingerprint else str(uuid4())
            st.session_state["simulation_pending_warning"] = (fingerprint, request_id)
            payload = {"epoch": state["epoch"], "category": category, "uav_id": target, "request_id": request_id}
            if write(fetch, path + "/incidents", payload, "[SIM] Fictional warning recorded."):
                st.session_state.pop("simulation_pending_warning", None)
                st.rerun()


def safety_history(rows):
    if rows:
        st.dataframe([
            {"Preset": title(row["preset_id"]), "State": title(row["status"]), "Incident ID": row["incident_id"],
             "Started (SIM UTC)": row["started"]["timestamp"],
             "Observation": (row["observation"] or {}).get("message"),
             "Outcome": row["outcome"], "Ended (SIM UTC)": (row["ended"] or {}).get("timestamp")}
            for row in rows
        ], hide_index=True)
    else:
        st.caption("No safety walkthroughs in this epoch.")


def archived_history(fetch, mission_id, persistence):
    with st.expander("Saved simulation history [SIM]"):
        if persistence != "sqlite":
            st.caption("Saved runs require a SQLite workspace.")
            return
        rows, error = fetch(f"{SIM}/archive/missions/{mission_id}")
        if error:
            st.warning(error)
        elif not rows:
            st.caption("No saved runs for this mission.")
        else:
            for row in rows:
                epoch = row["configuration"]["epoch"]
                st.markdown(f"**[SIM] Epoch {epoch} · {title(row['disposition'])}**")
                st.caption(f"{row['session_id']} · {row['timestamp']} · {row['coverage_percent']:g}% scripted coverage")
                st.write(f"Visited regions: {', '.join(row['visited_regions']) or 'None'}")
                if row["incident_history"]:
                    st.dataframe(row["incident_history"], hide_index=True,
                                 column_order=("kind", "timestamp", "incident_id"))
                if row["playback_events"]:
                    st.dataframe(row["playback_events"], hide_index=True,
                                 column_order=("kind", "timestamp", "region_id"))
                safety_history(row["demonstrations"])


def draw_simulation(fetch, *, online):
    st.header("UAV Simulation [SIM]")
    st.caption("Authored playback in fictional diagram units. Safety walkthroughs are demonstrations.")
    if notice := st.session_state.pop("simulation_notice", None):
        st.success(notice)
    if not online:
        st.warning("Backend offline. Playback, incident and safety controls are unavailable.")
        return
    registry, error = fetch("/api/missions")
    if error:
        st.error(error)
        return
    missions = {row["mission_id"]: row for row in registry["missions"]}
    labels = distinct_labels({key: value["name"] for key, value in missions.items()})
    mission_id = remembered_selectbox("Mission for simulation", list(missions), key="simulation_mission",
                                     format_func=labels.__getitem__)
    if mission_id is None:
        st.info("Select a mission with virtual UAVs associated with regions on its fictional coverage board.")
        return
    st.caption(f"Mission planning status · {missions[mission_id]['status']}")
    board, board_error = fetch(f"/api/coverage/{mission_id}")
    sessions, session_error = fetch(f"{SIM}?{urlencode({'mission_id': mission_id})}")
    if board_error or session_error:
        st.warning(board_error or session_error)
        return
    if not sessions:
        eligible = {row["uav_id"]: f"{row['display_name']} · {row['region_id']}" for row in board["uavs"]
                    if row["eligibility"] == "eligible" and row["region_id"]}
        chosen = st.multiselect("Playback participants", list(eligible), format_func=eligible.__getitem__,
                                max_selections=4, key=f"simulation_participants_{mission_id}")
        if not eligible:
            st.info("Assign a mission UAV to a region on Geospatial Coverage [SIM] to enable playback.")
        if st.button("Configure playback", disabled=not chosen or not board["writable"]):
            if write(fetch, SIM, {"mission_id": mission_id, "uav_ids": chosen}, "[SIM] Playback configured."):
                st.rerun()
        archived_history(fetch, mission_id, registry["persistence"])
        return

    path = f"{SIM}/{sessions[0]['session_id']}"

    polling = sessions[0]["status"] == "running"

    @st.fragment(run_every=1 if polling else None)
    def live():
        st.button("Refresh playback")
        snapshot, error = fetch(path + "/snapshot")
        if error:
            st.warning(f"Playback unavailable. {error}")
            if st.button("Rediscover playback"):
                st.rerun()
            return
        state = snapshot["state"]
        if polling and state["status"] != "running":
            st.rerun()
        names = telemetry(snapshot, board)
        playback_controls(fetch, path, state)
        st.subheader("Fictional incidents and safety [SIM]")
        counts = snapshot["incidents"]["counts"]
        st.caption(f"{counts['active']} active · {counts['acknowledged']} acknowledged · {counts['resolved']} resolved")
        incident_list, incident_error = fetch(path + "/incidents")
        if incident_error:
            st.warning(incident_error)
        elif incident_list["epoch"] == state["epoch"]:
            incident_controls(fetch, path, state, names, incident_list["incidents"])
        with st.expander("Current safety event history"):
            results, safety_error = fetch(path + "/safety")
            if safety_error:
                st.warning(safety_error)
            elif results["epoch"] == state["epoch"]:
                safety_history(results["demonstrations"])
        with st.expander("Current playback history"):
            st.dataframe(snapshot["history"]["events"], hide_index=True,
                         column_order=("kind", "elapsed_seconds", "timestamp", "region_id"))
        archived_history(fetch, mission_id, registry["persistence"])

    live()

