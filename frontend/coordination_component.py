"""Shared Streamlit controls for fictional UAV associations."""

import streamlit as st
from frontend.selection import distinct_labels, remembered_selectbox

COORDINATION_PATH = "/api/coordination"


def fetch_coordination(fetch_api):
    if message := st.session_state.pop("coordination_success", None):
        st.success(message)
    with st.spinner("Loading [SIM] mission associations…"):
        snapshot, error = fetch_api(COORDINATION_PATH)
    if error:
        st.error(error)
        st.info("The fleet and assignment controls are unavailable. Refresh to reconnect.")
    return snapshot


def _save_assignment(fetch_api, method, path, message, payload=None, *, reset_scope=None):
    _, error = fetch_api(path, method=method, payload=payload)
    if error:
        st.error(error)
    else:
        if reset_scope is not None:
            st.session_state[f"coord_reset_{reset_scope}"] = True
        st.session_state["coordination_success"] = message
        st.rerun()


def render_assignment_history(snapshot, mission_id=None):
    events = [event for event in snapshot["history"] if mission_id is None or event["mission_id"] == mission_id]
    with st.expander("[SIM] Assignment history"):
        if not events:
            st.info("No assignment events yet.")
            return
        st.dataframe([
            {
                "Time (UTC)": event["timestamp"],
                "Event": f'{event["action"]} · {event["reason"]}',
                "UAV ID": event["uav_id"],
                "Mission ID": event["mission_id"],
            }
            for event in events
        ], hide_index=True)


def render_assignment_controls(fetch_api, snapshot, *, mission_id=None, uav_id=None):
    """Show the same association record from either page."""
    st.subheader("[SIM] Mission associations")
    scope = mission_id or uav_id
    target_key = f"coord_target_{scope}"
    example_key = f"coord_example_{scope}"
    if st.session_state.pop(f"coord_reset_{scope}", False):
        st.session_state[target_key] = None
        st.session_state[example_key] = snapshot["examples"][0]
        st.session_state.pop(f"remembered_{target_key}", None)
        st.session_state.pop(f"remembered_{example_key}", None)
    missions = {mission["mission_id"]: mission for mission in snapshot["missions"]}
    uavs = {uav["uav_id"]: uav for uav in snapshot["fleet"]["uavs"]}
    assignments = [
        assignment for assignment in snapshot["assignments"]
        if assignment["mission_id"] == mission_id or assignment["uav_id"] == uav_id
    ]
    if not assignments:
        st.info("No virtual UAVs are associated with this mission." if mission_id else "[SIM] Idle · No associated mission.")
    else:
        for assignment in assignments:
            mission = missions[assignment["mission_id"]]
            uav = uavs[assignment["uav_id"]]
            st.text(f'{uav["display_name"]} → {mission["name"]} ({mission["mission_type"]})')
            st.caption(f'[SIM] Activity · {assignment["activity"]}')
        by_id = {assignment["assignment_id"]: assignment for assignment in assignments}
        selected = remembered_selectbox(
            "Association to unassign",
            list(by_id),
            format_func=lambda key: uavs[by_id[key]["uav_id"]]["display_name"],
            key=f"coord_remove_select_{scope}",
            default=next(iter(by_id)) if uav_id and len(by_id) == 1 else None,
        )
        confirmed = st.checkbox("Confirm unassignment", key=f"coord_confirm_{selected}",
                                disabled=selected not in by_id)
        if st.button("Unassign Virtual UAV", key=f"coord_remove_{scope}",
                     disabled=selected not in by_id or not confirmed):
            selected_uav = by_id[selected]["uav_id"]
            _save_assignment(
                fetch_api, "DELETE", f"{COORDINATION_PATH}/assignments/{selected_uav}?assignment_id={selected}",
                "[SIM] Virtual UAV unassigned.",
            )

    if assignments or mission_id and snapshot["assignments"]:
        st.caption("A virtual UAV can have only one active association. Unassign it before assigning it again.")

    if mission_id:
        if mission_id not in missions:
            st.caption("This mission is no longer eligible for assignments. Refresh if its planning status changed.")
            return
        options = {key: uav["display_name"] for key, uav in uavs.items() if uav["available"]}
        st.caption(f"Available virtual UAVs: {len(options)}")
        elsewhere = [assignment for assignment in snapshot["assignments"] if assignment["mission_id"] != mission_id]
        if elsewhere:
            with st.expander(f"Already associated with other missions ({len(elsewhere)})"):
                for assignment in elsewhere:
                    source_name = uavs[assignment["uav_id"]]["display_name"]
                    destination_name = missions[assignment["mission_id"]]["name"]
                    st.text(f"{source_name} → {destination_name}")
        if not options:
            st.caption("No virtual UAVs are currently available for assignment.")
            return
    else:
        if assignments or uav_id not in uavs or not uavs[uav_id]["available"]:
            return
        options = {key: f'{mission["name"]} ({mission["mission_type"]})' for key, mission in missions.items()}
        if not options:
            st.caption("Create or reopen a mission before assigning this virtual UAV.")
            return

    # Selection must reach Streamlit before the Assign button can be enabled.
    with st.container():
        labels = distinct_labels(options)
        target = remembered_selectbox("Available virtual UAV" if mission_id else "Mission", list(options),
                                      format_func=labels.__getitem__, key=target_key)
        example = remembered_selectbox("Assignment example", snapshot["examples"], key=example_key,
                                       default=snapshot["examples"][0])
        if st.button("Assign Virtual UAV", key=f"coord_assign_{scope}", disabled=target not in options):
            _save_assignment(
                fetch_api, "POST", f"{COORDINATION_PATH}/assignments", "[SIM] Virtual UAV assigned.",
                {"uav_id": uav_id or target, "mission_id": mission_id or target, "example": example},
                reset_scope=scope,
            )
