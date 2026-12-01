"""Presentation and operator controls for fictional coverage boards."""

import streamlit as st

from frontend.map_component import draw_coverage_map

COVERAGE_PATH = "/api/coverage"


def _save(fetch_api, path, payload, message, *, method="PUT"):
    _, error = fetch_api(path, method=method, payload=payload)
    if error:
        st.error(error)
    else:
        st.session_state["coverage_notice"] = message
        st.rerun()


def _manual_controls(fetch_api, path, board, names, eligible):
    st.subheader("Manual region associations [SIM]")
    mission_id = board["mission_id"]
    regions = {region["region_id"]: region for region in board["regions"]}
    region_id = st.selectbox("Coverage region", list(regions), index=None,
                             key=f"coverage_region_{mission_id}_{board['layout']}")
    if region_id not in regions:
        return
    current = regions[region_id]["association"]
    if current:
        st.caption(f"Current association: {names[current['uav_id']]} ({current['source']}).")
    choices = [uav["uav_id"] for uav in eligible if uav["region_id"] in (None, region_id)]
    choice = st.selectbox("Eligible virtual UAV", choices, index=None, format_func=names.__getitem__,
                          key=f"coverage_uav_{mission_id}_{region_id}")
    if not choices:
        st.info("Associate a virtual UAV with this mission first, or clear its other region.")
    first, second = st.columns(2)
    region_path = f"{path}/regions/{region_id}"
    if first.button("Save region association", disabled=choice not in choices):
        _save(fetch_api, region_path, {"uav_id": choice}, "Manual region association saved.")
    if second.button("Clear region association", disabled=current is None):
        _save(fetch_api, region_path, {"uav_id": None}, "Region association cleared.")


def _scenario_controls(fetch_api, path, mission_id, names, eligible):
    st.subheader("Predefined walkthrough [SIM]")
    scenarios, error = fetch_api(f"{COVERAGE_PATH}/scenarios")
    if error:
        st.error(error)
        return
    catalog = {scenario["scenario_id"]: scenario for scenario in scenarios}
    chosen = st.selectbox("Preview fictional scenario", list(catalog), index=None,
                          format_func=lambda key: catalog[key]["name"], key=f"coverage_scenario_{mission_id}")
    if chosen is None:
        return
    scenario = catalog[chosen]
    required = scenario["required_uavs"]
    st.write(f"[SIM] {required} predefined UAV slots · {scenario['layout']} layout")
    st.caption("Scripted visited regions: " + ", ".join(scenario["visited_regions"]))
    with st.expander("Preview diagram"):
        draw_coverage_map(scenario["preview_regions"], f"coverage_preview_{mission_id}_{chosen}")
    if len(eligible) < required:
        st.info("This mission has too few eligible UAVs for the previewed scenario.")
    selected = [
        st.selectbox(f"Region {region_id} · choose a mission UAV", [uav["uav_id"] for uav in eligible],
                     index=None, format_func=names.__getitem__, key=f"coverage_slot_{mission_id}_{chosen}_{region_id}")
        for region_id in scenario["slot_regions"]
    ]
    if None not in selected and len(set(selected)) < required:
        st.warning("Choose a different UAV for each slot.")
    confirmed = st.checkbox("Replace this coverage board with the predefined example",
                            key=f"coverage_apply_confirm_{mission_id}_{chosen}")
    if st.button("Apply fictional scenario", disabled=not confirmed or None in selected or len(set(selected)) != required):
        _save(fetch_api, f"{path}/scenario", {"scenario_id": chosen, "uav_ids": selected},
              "Fictional scenario applied.", method="POST")


def draw_coverage(fetch_api):
    st.header("Geospatial Coverage [SIM]")
    st.caption("Fictional diagrams in local units. Board changes preserve mission search areas and mission-level UAV associations.")
    if notice := st.session_state.pop("coverage_notice", None):
        st.success(notice)
    st.button("Refresh coverage")
    with st.spinner("Loading missions…"):
        registry, error = fetch_api("/api/missions")
    if error:
        st.error(error)
        return
    missions = {mission["mission_id"]: mission["name"] for mission in registry["missions"]}
    if not missions:
        st.info("Create a mission in Mission Management to open a fictional coverage board.")
        return
    mission_id = st.selectbox("Mission for coverage", list(missions), index=None,
                              format_func=lambda key: f"{missions[key]} ({key})")
    if mission_id is None:
        return

    path = f"{COVERAGE_PATH}/{mission_id}"
    with st.spinner("Loading fictional coverage…"):
        board, error = fetch_api(path)
    if error:
        st.error(error)
        return

    summary = board["summary"]
    for column, label, value in zip(st.columns(4), ("Regions", "Associated / unassociated", "Participating UAVs", "Coverage"),
                                    (summary["total"], f"{summary['associated']} / {summary['unassociated']}",
                                     summary["participating_uavs"], f"{summary['coverage_percent']}%"), strict=True):
        column.metric(f"[SIM] {label}", value)
    st.caption(f"[SIM] Visited: {summary['visited']} · Remaining: {summary['remaining']} · Coverage counts regions equally.")
    if scenario := board["scenario"]:
        st.caption(f"[SIM] {scenario['name']} · Scripted resource requirement: {scenario['required_uavs']} UAVs.")
    st.caption("Blue outline = associated · Dashed slate outline = unassigned · Green fill = visited · Pale fill = remaining")

    names = {uav["uav_id"]: uav["display_name"] for uav in board["uavs"]}
    draw_coverage_map(board["regions"], f"coverage_map_{mission_id}_{board['layout']}")
    st.dataframe([
        {"Region": region["region_id"], "[SIM] progress": "Visited" if region["visited"] else "Remaining",
         "Virtual UAV": names[region["association"]["uav_id"]] if region["association"] else "Unassigned",
         "Association source": region["association"]["source"] if region["association"] else "—"}
        for region in board["regions"]
    ], hide_index=True)
    with st.expander("Coverage diagram data"):
        st.json(board)
    if not board["writable"]:
        st.info("Coverage boards for completed or cancelled missions are read-only.")
        return

    eligible = [uav for uav in board["uavs"] if uav["eligibility"] == "eligible"]
    with st.expander(f"Virtual UAV eligibility [SIM] ({len(eligible)} eligible)"):
        if not board["uavs"]:
            st.info("No virtual UAVs exist yet.")
        for uav in board["uavs"]:
            state = f"associated with {uav['region_id']}" if uav["region_id"] else uav["eligibility"]
            st.text(f"{uav['display_name']} · {state}")
    _manual_controls(fetch_api, path, board, names, eligible)
    _scenario_controls(fetch_api, path, mission_id, names, eligible)
    with st.expander("Reset coverage or switch layout"):
        layouts = {"square": "Square grid", "polygon": "Polygon subdivision"}
        layout = st.selectbox("Blank coverage layout", list(layouts), index=list(layouts).index(board["layout"]),
                              format_func=layouts.__getitem__, key=f"coverage_layout_{mission_id}_{board['layout']}")
        confirmed = st.checkbox("Clear coverage associations and scripted visits", key=f"coverage_reset_{mission_id}")
        if st.button("Reset coverage board", disabled=not confirmed):
            _save(fetch_api, f"{path}/layout", {"layout": layout}, "Coverage board reset.")
