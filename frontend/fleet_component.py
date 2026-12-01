"""Streamlit presentation for the authoritative virtual fleet API."""

import streamlit as st

FLEET_PATH = "/api/fleet"


def _save(fetch_api, method, path, message, payload=None):
    _, error = fetch_api(path, method=method, payload=payload)
    if error:
        st.error(error)
    else:
        st.session_state["fleet_success"] = message
        st.rerun()


def _render_fleet_configuration(fetch_api, fleet, labels):
    st.subheader("Configure fleet size")
    total = fleet["total_count"]
    target = st.number_input(
        "Target fleet size", min_value=0, max_value=fleet["max_size"], value=total,
        key=f"fleet_target_{total}",
    )
    remove_count = total - target
    remove_ids = []
    confirmed = True
    if remove_count > 0:
        st.warning(f"Reducing the fleet will permanently remove {remove_count} selected virtual UAV(s).")
        remove_ids = st.multiselect(
            f"Select exactly {remove_count} virtual UAV(s) to remove",
            options=list(labels),
            format_func=labels.__getitem__,
        )
        if len(remove_ids) == remove_count:
            confirmed = st.checkbox(
                "Confirm removal of the selected virtual UAVs",
                key="fleet_confirm_resize_" + "_".join(sorted(remove_ids)),
            )
        else:
            confirmed = False
    if st.button(
        "Apply fleet size",
        disabled=target == total or not confirmed or (remove_count > 0 and len(remove_ids) != remove_count),
    ):
        _save(fetch_api, "PUT", f"{FLEET_PATH}/size", f"Fleet size updated to {target}.",
              {"target_size": target, "remove_ids": remove_ids})


def draw_virtual_fleet(fetch_api):
    """Render a fleet snapshot and send all changes through FastAPI."""
    st.header("Virtual UAV Fleet [SIM]")
    st.caption("Software-only registry. Battery, status, and availability are synthetic. Restarting FastAPI clears the fleet.")
    if message := st.session_state.pop("fleet_success", None):
        st.success(message)
    st.button("Refresh Fleet")
    with st.spinner("Loading virtual fleet…"):
        fleet, error = fetch_api(FLEET_PATH)
    if error:
        st.error(error)
        st.info("The fleet and its write controls are unavailable. Use Refresh Fleet to reconnect.")
        return

    total, available = st.columns(2)
    total.metric("[SIM] Total UAVs", fleet["total_count"])
    available.metric("[SIM] Available UAVs", fleet["available_count"])

    records = {uav["uav_id"]: uav for uav in fleet["uavs"]}
    labels = {uav_id: f"{uav['display_name']} ({uav_id})" for uav_id, uav in records.items()}
    _render_fleet_configuration(fetch_api, fleet, labels)

    with st.form("add_virtual_uav", clear_on_submit=True):
        name = st.text_input("New virtual UAV display name", max_chars=80)
        if st.form_submit_button("Add Virtual UAV"):
            _save(fetch_api, "POST", f"{FLEET_PATH}/uavs", "Virtual UAV added.", {"display_name": name})

    st.subheader("Virtual UAV records [SIM]")
    if not records:
        st.info("No virtual UAVs yet. Configure the fleet size or add a virtual UAV.")
        return

    uav_id = st.selectbox("Select a virtual UAV", options=list(records), format_func=labels.__getitem__)
    uav = records[uav_id]
    status, availability, battery = st.columns(3)
    status.metric("[SIM] Status", uav["status"])
    availability.metric("[SIM] Availability", "Available" if uav["available"] else "Unavailable")
    battery.metric("[SIM] Battery", f"{uav['battery_pct']}%")
    st.caption(f"Created {uav['created_at']} · Updated {uav['updated_at']}")
    path = f"{FLEET_PATH}/uavs/{uav_id}"
    with st.form(f"rename_virtual_uav_{uav_id}"):
        name = st.text_input("Display name", value=uav["display_name"], max_chars=80)
        if st.form_submit_button("Save Display Name"):
            _save(fetch_api, "PATCH", path, "Display name saved.", {"display_name": name})

    confirmed = st.checkbox("Confirm removal of this virtual UAV", key=f"fleet_remove_{uav_id}")
    if st.button("Remove Virtual UAV", disabled=not confirmed):
        _save(fetch_api, "DELETE", path, "Virtual UAV removed.")
