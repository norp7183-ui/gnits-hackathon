"""Presentation and operator controls for fictional coverage boards."""

from urllib.parse import urlencode

import streamlit as st

from frontend.map_component import draw_coverage_diagram, draw_coverage_map
from frontend.selection import distinct_labels, remembered_selectbox

COVERAGE_PATH = "/api/coverage"


def _save(fetch_api, path, payload, message, *, method="PUT", confirmation_key=None):
    _, error = fetch_api(path, method=method, payload=payload)
    if error:
        st.error(error)
    else:
        st.session_state["coverage_notice"] = message
        if confirmation_key:
            st.session_state["coverage_clear_confirmation"] = confirmation_key
        st.rerun()


def _manual_controls(fetch_api, path, board, names, eligible):
    st.caption("Choose a region to view its current association, replace its UAV, or clear it.")
    mission_id = board["mission_id"]
    regions = {region["region_id"]: region for region in board["regions"]}
    region_id = remembered_selectbox("Coverage region", list(regions),
                                    key=f"coverage_region_{mission_id}_{board['layout']}")
    if region_id not in regions:
        return
    current = regions[region_id]["association"]
    if current:
        st.caption(f"Current association: {names[current['uav_id']]} ({current['source']}).")
    choices = [uav["uav_id"] for uav in eligible if uav["region_id"] in (None, region_id)]
    choice = remembered_selectbox("Eligible virtual UAV", choices, format_func=names.__getitem__,
                                 key=f"coverage_uav_{mission_id}_{region_id}")
    if not choices:
        st.info("Associate a virtual UAV with this mission first, or clear its other region.")
    first, second = st.columns(2)
    region_path = f"{path}/regions/{region_id}"
    if first.button("Associate selected UAV", disabled=choice not in choices):
        _save(fetch_api, region_path, {"uav_id": choice}, "Manual region association saved.")
    if second.button("Remove UAV from this region", disabled=current is None):
        _save(fetch_api, region_path, {"uav_id": None}, "Region association cleared.")


def _scenario_controls(fetch_api, path, mission_id, names, eligible):
    st.caption("Previewing leaves the active board intact. Applying replaces this mission's coverage only.")
    scenarios, error = fetch_api(f"{COVERAGE_PATH}/scenarios")
    if error:
        st.error(error)
        return
    catalog = {scenario["scenario_id"]: scenario for scenario in scenarios}
    chosen = remembered_selectbox("Preview fictional scenario", list(catalog),
                                 format_func=lambda key: catalog[key]["name"], key=f"coverage_scenario_{mission_id}")
    if chosen not in catalog:
        return
    scenario = catalog[chosen]
    required = scenario["required_uavs"]
    st.write(f"[SIM] {required} predefined UAV slots · {scenario['layout']} layout")
    st.caption("Scripted visited regions: " + ", ".join(scenario["visited_regions"]))
    with st.expander("Preview diagram", expanded=True):
        draw_coverage_diagram(scenario["preview_regions"])
    if len(eligible) < required:
        st.info("This mission has too few eligible UAVs for the previewed scenario.")
    selected = [
        remembered_selectbox(f"Region {region_id} · choose a mission UAV", [uav["uav_id"] for uav in eligible],
                             format_func=names.__getitem__, key=f"coverage_slot_{mission_id}_{chosen}_{region_id}")
        for region_id in scenario["slot_regions"]
    ]
    if None not in selected and len(set(selected)) < required:
        st.warning("Choose a different UAV for each slot.")
    confirmation_key = f"coverage_apply_confirm_{mission_id}_{chosen}"
    confirmed = st.checkbox("Replace this coverage board with the predefined example", key=confirmation_key)
    if st.button("Apply fictional scenario", disabled=not confirmed or None in selected or len(set(selected)) != required):
        _save(fetch_api, f"{path}/scenario", {"scenario_id": chosen, "uav_ids": selected},
              "Fictional scenario applied.", method="POST", confirmation_key=confirmation_key)


def draw_coverage(fetch_api):
    st.header("Geospatial Coverage [SIM]")
    st.caption("This board represents a predefined fictional walkthrough. Live authored playback has a separate clock and visit counter.")
    if notice := st.session_state.pop("coverage_notice", None):
        st.success(notice)
    if confirmation_key := st.session_state.pop("coverage_clear_confirmation", None):
        st.session_state[confirmation_key] = False
    st.button("Refresh coverage")
    with st.spinner("Loading missions…"):
        registry, error = fetch_api("/api/missions")
    if error:
        st.error(error)
        st.caption("Coverage controls are unavailable until the backend reconnects.")
        return
    persistence = registry.get("persistence")
    if persistence == "sqlite":
        st.caption("Boards persist in SQLite mode.")
    elif persistence == "in-memory":
        st.caption("In-memory boards clear on backend restart.")
    missions = {mission["mission_id"]: mission["name"] for mission in registry["missions"]}
    if not missions:
        st.info("Create a mission in Mission Management to open a fictional coverage board.")
        return
    labels = distinct_labels(missions)
    mission_id = remembered_selectbox("Mission for coverage", list(missions), key="coverage_mission",
                                      format_func=labels.__getitem__)
    if mission_id is None:
        st.info("Select a mission to open its active coverage board.")
        return

    path = f"{COVERAGE_PATH}/{mission_id}"
    with st.spinner("Loading fictional coverage…"):
        board, error = fetch_api(path)
    if error:
        st.error(error)
        st.caption("Coverage controls are unavailable until the mission board can be loaded.")
        return

    names = {uav["uav_id"]: uav["display_name"] for uav in board["uavs"]}
    eligible = [uav for uav in board["uavs"] if uav["eligibility"] == "eligible"]
    st.subheader("Mission virtual UAVs [SIM]")
    if eligible:
        st.caption(", ".join(uav["display_name"] for uav in eligible))
    else:
        st.info("No UAVs are associated with this mission. Assign them in Mission Management or Virtual UAV Fleet.")
    with st.expander("Review UAV eligibility"):
        if not board["uavs"]:
            st.info("No virtual UAVs exist yet.")
        for uav in board["uavs"]:
            state = f"associated with {uav['region_id']}" if uav["region_id"] else uav["eligibility"]
            st.text(f"{uav['display_name']} · {state}")

    st.subheader("Active coverage board [SIM]")
    st.caption("Square grid" if board["layout"] == "square" else "Polygon subdivision")
    draw_coverage_diagram(board["regions"])
    st.caption("Solid blue outline = associated · Dashed outline = unassigned · Green fill = visited · Gray fill = remaining")
    if st.checkbox("Show optional interactive map", key=f"coverage_interactive_{mission_id}"):
        st.caption("Pan and zoom use external Leaflet assets. If the interactive map is blank, the diagram above remains available.")
        draw_coverage_map(board["regions"], f"coverage_map_{mission_id}_{board['layout']}")

    summary = board["summary"]
    for column, label, value in zip(st.columns(4), ("Regions", "Associated / unassociated", "Participating UAVs", "Coverage"),
                                    (summary["total"], f"{summary['associated']} / {summary['unassociated']}",
                                     summary["participating_uavs"], f"{summary['coverage_percent']}%"), strict=True):
        column.metric(f"[SIM] {label}", value)
    st.caption(f"[SIM] Visited: {summary['visited']} · Remaining: {summary['remaining']} · Coverage counts regions equally.")
    if scenario := board["scenario"]:
        st.caption(f"[SIM] {scenario['name']} · Scripted resource requirement: {scenario['required_uavs']} UAVs.")
    if st.checkbox("Show current playback progress", key=f"coverage_live_{mission_id}"):
        sessions, error = fetch_api(f"/api/simulation?{urlencode({'mission_id': mission_id})}")
        if error:
            st.warning(error)
        elif not sessions:
            st.caption("No playback session is configured for this board.")
        else:
            frame, error = fetch_api(f"/api/simulation/{sessions[0]['session_id']}/coverage")
            if error:
                st.warning(error)
            else:
                st.caption(f"[SIM] Playback epoch {frame['epoch']} · {frame['status'].title()} · "
                           f"{frame['visited']} sampled visits · {frame['coverage_percent']:g}% scripted progress")
    with st.expander("Review current region associations"):
        st.dataframe([
            {"Region": region["region_id"], "[SIM] progress": "Visited" if region["visited"] else "Remaining",
             "Virtual UAV": names[region["association"]["uav_id"]] if region["association"] else "Unassigned",
             "Association source": region["association"]["source"] if region["association"] else "—"}
            for region in board["regions"]
        ], hide_index=True)
    with st.expander("Technical details and JSON"):
        st.json(board)
    if not board["writable"]:
        st.info("Coverage boards for completed or cancelled missions are read-only.")
        return

    actions = ["Manual associations", "Preview walkthrough", "Reset or change layout"]
    action_key = f"coverage_action_{mission_id}"
    saved_action_key = f"remembered_{action_key}"

    def remember_action():
        st.session_state[saved_action_key] = st.session_state[action_key]

    action = st.radio("Coverage actions", actions, horizontal=True,
                      index=actions.index(st.session_state.get(saved_action_key, actions[0])),
                      key=action_key, on_change=remember_action)
    if action == actions[0]:
        _manual_controls(fetch_api, path, board, names, eligible)
    elif action == actions[1]:
        _scenario_controls(fetch_api, path, mission_id, names, eligible)
    else:
        st.caption("Reset clears this board's region associations and scripted visits. Mission and fleet records are preserved.")
        layouts = {"square": "Square grid", "polygon": "Polygon subdivision"}
        layout = remembered_selectbox("Blank coverage layout", list(layouts), default=board["layout"],
                                     format_func=layouts.__getitem__, key=f"coverage_layout_{mission_id}_{board['layout']}")
        confirmation_key = f"coverage_reset_{mission_id}"
        confirmed = st.checkbox("Clear coverage associations and scripted visits", key=confirmation_key)
        if st.button("Reset coverage board", disabled=not confirmed):
            _save(fetch_api, f"{path}/layout", {"layout": layout}, "Coverage board reset.",
                  confirmation_key=confirmation_key)
