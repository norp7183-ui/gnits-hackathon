"""Streamlit presentation and HTTP client for AURORA Mission Management."""

from __future__ import annotations

import copy
import json
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4
import requests
import streamlit as st
from frontend.coordination_component import fetch_coordination, render_assignment_controls, render_assignment_history
from frontend.selection import distinct_labels, remembered_selectbox, remembered_text_input

from src.geo.utils import summarize_polygon
from src.mission.models import (
    MissionCreate,
    MissionPriority,
    MissionStatus,
    MissionType,
    MissionUpdate,
)


def _init_mission_ui_state() -> None:
    if "selected_mission_id" not in st.session_state:
        st.session_state["selected_mission_id"] = None
    if "confirm_delete_mission_id" not in st.session_state:
        st.session_state["confirm_delete_mission_id"] = None
    if "mission_flash_success" not in st.session_state:
        st.session_state["mission_flash_success"] = None


def _extract_error_detail(response: requests.Response) -> str:
    """Extract readable validation message from FastAPI error payload."""
    try:
        payload = response.json()
        if isinstance(payload, dict) and "detail" in payload:
            detail = payload["detail"]
            return detail if isinstance(detail, str) else json.dumps(detail)
    except ValueError:
        pass
    return f"HTTP {response.status_code}: {response.text or 'Request failed'}"


class MissionClient:
    """Use the FastAPI registry and retain only unresolved create requests across reruns."""

    def __init__(self, api_base_url: str, session_state, timeout: float = 3.0) -> None:
        self.api_base_url = api_base_url.rstrip("/")
        self.session_state = session_state
        self.timeout = timeout
        self.available = False

    def _request(self, send, path: str = "", **kwargs) -> Tuple[Optional[dict], Optional[str]]:
        try:
            response = send(f"{self.api_base_url}/api/missions{path}", timeout=self.timeout, **kwargs)
        except requests.Timeout:
            self.available = False
            return None, "Mission API request timed out."
        except requests.ConnectionError:
            self.available = False
            return None, "Mission backend unavailable. Check that FastAPI is running."
        except requests.RequestException:
            self.available = False
            return None, "Could not complete the mission API request."

        if response.status_code >= 400:
            detail = _extract_error_detail(response)
            if response.status_code in (400, 422):
                return None, f"Mission validation error: {detail}"
            if response.status_code == 408 or response.status_code >= 500:
                self.available = False
            return None, f"Mission API error (HTTP {response.status_code}): {detail}"

        try:
            data = response.json()
        except ValueError:
            data = None
        if not isinstance(data, dict):
            self.available = False
            return None, "Mission API returned an invalid response."
        return data, None

    def list_missions(self, params: dict) -> Tuple[Optional[List[dict]], Optional[str]]:
        data, error = self._request(requests.get, params=params)
        self.available = data is not None and isinstance(data.get("missions"), list)
        if self.available:
            return data["missions"], None
        return None, error or "Mission API returned an invalid registry response."

    @property
    def has_pending_create(self) -> bool:
        return self.session_state.get("pending_mission_create") is not None

    def create_mission(self, payload: MissionCreate) -> Tuple[Optional[dict], Optional[str]]:
        if not self.available:
            return None, "Mission writes are unavailable until the registry reconnects."
        if self.has_pending_create:
            return None, "Retry the unresolved creation before creating another mission."
        self.session_state["pending_mission_create"] = {
            "key": str(uuid4()),
            "payload": payload.model_dump(mode="json"),
        }
        return self.retry_create()

    def retry_create(self) -> Tuple[Optional[dict], Optional[str]]:
        if not self.available:
            return None, "Mission writes are unavailable until the registry reconnects."
        pending = self.session_state.get("pending_mission_create")
        if pending is None:
            return None, "There is no unresolved creation to retry."
        data, error = self._request(
            requests.post, json=pending["payload"], headers={"Idempotency-Key": pending["key"]}
        )
        if data is not None and not isinstance(data.get("mission_id"), str):
            self.available = False
            error = "Mission API returned an invalid creation response."
            data = None
        if self.available:
            self.session_state.pop("pending_mission_create", None)
        else:
            error = f"{error} The creation outcome is unknown. Retry the same request after reconnecting."
        return data, error

    def update_mission(self, mission_id: str, payload: MissionUpdate) -> Tuple[Optional[dict], Optional[str]]:
        if not self.available:
            return None, "Mission writes are unavailable until the registry reconnects."
        return self._request(requests.put, f"/{mission_id}", json=payload.model_dump(mode="json"))

    def transition_status(self, mission_id: str, target_status: MissionStatus) -> Tuple[Optional[dict], Optional[str]]:
        if not self.available:
            return None, "Mission writes are unavailable until the registry reconnects."
        return self._request(requests.post, f"/{mission_id}/status", json={"status": target_status.value})

    def delete_mission(self, mission_id: str) -> Tuple[bool, Optional[str]]:
        if not self.available:
            return False, "Mission writes are unavailable until the registry reconnects."
        data, error = self._request(requests.delete, f"/{mission_id}")
        return bool(data and data.get("deleted")), error


def _render_active_geospatial_status(active_search_area: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Display active Phase 4 search area availability without mutating it."""
    summary = summarize_polygon(active_search_area) if active_search_area else None
    if summary is not None:
        st.success(
            f"🗺️ Active Geospatial Search Area available: "
            f"**{summary['area_km2']:.3f} km²** area · "
            f"**{summary['perimeter_km']:.3f} km** perimeter · "
            f"**{summary['vertex_count']}** vertices."
        )
        return summary

    st.info(
        "🗺️ No search area currently drawn in **Geospatial Intelligence**. "
        "You can create a mission without an area now and attach one later."
    )
    return None


_CREATE_FORM_DEFAULTS = {
    "create_mission_name": "",
    "create_mission_type": MissionType.SEARCH_AND_RESCUE.value,
    "create_mission_priority": MissionPriority.MEDIUM.value,
    "create_mission_objective": "",
    "create_mission_description": "",
    "create_mission_attach_area": False,
}


def _render_create_mission_form(
    client: MissionClient,
    active_search_area: Optional[Dict[str, Any]],
    active_summary: Optional[Dict[str, Any]],
) -> None:
    """Render the Mission Creation form and handle submission."""
    reset = st.session_state.pop("reset_create_mission_form", False)
    for key, default in _CREATE_FORM_DEFAULTS.items():
        if reset or key not in st.session_state:
            st.session_state[key] = default

    with st.expander("➕ Create New Mission", expanded=True):
        if client.has_pending_create:
            st.warning("The previous creation is unresolved. Retry the saved request to avoid creating a duplicate.")
            if st.button("Retry Mission Creation", disabled=not client.available):
                _handle_create_result(*client.retry_create())
        with st.form("create_mission_form", clear_on_submit=False):
            c1, c2, c3 = st.columns([2, 1, 1])
            name = c1.text_input(
                "Mission Name *", placeholder="e.g., Flood Zone Sector-A Survey", key="create_mission_name"
            )
            mission_type = c2.selectbox(
                "Mission Type *",
                options=[t.value for t in MissionType],
                key="create_mission_type",
            )
            priority = c3.selectbox(
                "Priority *",
                options=[p.value for p in MissionPriority],
                key="create_mission_priority",
            )
            objective = st.text_input(
                "Mission Objective *",
                placeholder="e.g., Locate stranded individuals and map road blockages",
                key="create_mission_objective",
            )
            description = st.text_area(
                "Description (required before marking Ready)",
                placeholder="Operational notes, target objects, and safety boundaries...",
                height=80,
                key="create_mission_description",
            )
            attach_area = st.checkbox(
                "Attach current Geospatial Search Area",
                disabled=active_summary is None,
                key="create_mission_attach_area",
            )

            submitted = st.form_submit_button(
                "Create Mission", type="primary",
                disabled=not client.available or client.has_pending_create,
            )
            if submitted:
                area_to_attach = (
                    copy.deepcopy(active_search_area)
                    if (attach_area and active_summary is not None and active_search_area is not None)
                    else None
                )
                try:
                    payload = MissionCreate(
                        name=name,
                        description=description,
                        mission_type=MissionType(mission_type),
                        objective=objective,
                        priority=MissionPriority(priority),
                        search_area=area_to_attach,
                    )
                except ValueError as exc:
                    st.error(f"Validation error: {exc}")
                    return

                _handle_create_result(*client.create_mission(payload))


def _handle_create_result(created: Optional[dict], error: Optional[str]) -> None:
    if error:
        st.error(error)
    elif created is not None:
        st.session_state["reset_create_mission_form"] = True
        st.session_state["selected_mission_id"] = created["mission_id"]
        st.session_state["confirm_delete_mission_id"] = None
        st.session_state["mission_flash_success"] = f"Mission `{created['mission_id']}` created in Draft status."
        st.rerun()


def _render_mission_details(
    client: MissionClient,
    mission: Dict[str, Any],
    active_search_area: Optional[Dict[str, Any]],
    active_summary: Optional[Dict[str, Any]],
) -> None:
    """Render selected mission metadata, search-area summary, lifecycle controls, edit, and delete."""
    mission_id = mission["mission_id"]
    status_val = mission["status"]

    st.subheader(f"📋 {mission['name']} (`{mission_id}`)")

    m1, m2, m3, m4 = st.columns(4)
    m1.metric("Status", status_val)
    m2.metric("Priority", mission["priority"])
    m3.metric("Mission Type", mission["mission_type"])
    area_summary = mission.get("search_area_summary")
    m4.metric(
        "Search Area",
        f"{area_summary['area_km2']:.3f} km²" if area_summary else "Unassigned",
    )

    st.markdown(f"**Objective:** {mission['objective']}")
    st.markdown(
        f"**Description:** {mission['description'] if mission['description'] else '_Not specified yet_'}"
    )
    st.caption(f"Created: `{mission['created_at']}` · Last Updated: `{mission['updated_at']}`")

    if status_val in {MissionStatus.IN_PROGRESS.value, MissionStatus.COMPLETED.value}:
        st.info(
            "🧪 **Planning Lifecycle Only:** `In Progress` and `Completed` describe the mission plan. "
            "Fictional playback has its own state."
        )

    readiness = mission.get("readiness", {})
    if readiness.get("is_ready"):
        st.success("✅ Readiness Check: All required mission details and search area are valid.")
    else:
        missing = readiness.get("missing_requirements", [])
        st.warning(f"⚠️ Not Ready yet — missing: {', '.join(missing)}")

    # Associated Search Area Summary
    with st.container(border=True):
        st.markdown("**Associated Geospatial Search Area**")
        if area_summary and mission.get("search_area"):
            a1, a2, a3, a4 = st.columns(4)
            a1.metric("Geometry", area_summary["geometry_type"])
            a2.metric("Vertices", str(area_summary["vertex_count"]))
            a3.metric("Area", f"{area_summary['area_km2']:.3f} km²")
            a4.metric("Perimeter", f"{area_summary['perimeter_km']:.3f} km")
            cent = area_summary["centroid"]
            bbox = area_summary["bounding_box"]
            st.caption(f"Centroid (lon, lat): `{cent[0]:.6f}, {cent[1]:.6f}` · BBox: `{bbox}`")
            with st.expander("View Associated GeoJSON", expanded=False):
                st.code(json.dumps(mission["search_area"], indent=2), language="json")
        else:
            st.info("No search area assigned to this mission.")

    # Lifecycle Transition Controls
    allowed_transitions: List[str] = mission.get("allowed_transitions", [])
    if st.session_state.pop(f"mission_reset_transition_{mission_id}", False):
        st.session_state.pop(f"transition_select_{mission_id}", None)
    with st.container(border=True):
        st.markdown("**Mission Lifecycle Transition**")
        if not allowed_transitions:
            st.caption(f"No further lifecycle transitions available from `{status_val}`.")
        else:
            t_col1, t_col2 = st.columns([2, 1])
            target_choice = t_col1.selectbox(
                "Next Status",
                options=allowed_transitions,
                index=None,
                key=f"transition_select_{mission_id}",
            )
            if t_col2.button("Apply Status", key=f"transition_btn_{mission_id}", use_container_width=True,
                             disabled=not client.available or target_choice not in allowed_transitions):
                updated, err = client.transition_status(mission_id, MissionStatus(target_choice))
                if err:
                    st.error(err)
                elif updated is not None:
                    st.session_state[f"mission_reset_transition_{mission_id}"] = True
                    st.session_state["mission_flash_success"] = (
                        f"Mission `{mission_id}` moved to `{updated['status']}`."
                    )
                    st.rerun()

    # Edit Mission Details
    with st.expander("✏️ Edit Mission", expanded=False):
        if status_val in {MissionStatus.COMPLETED.value, MissionStatus.CANCELLED.value}:
            st.info(f"Editing is disabled while mission status is `{status_val}`.")
        else:
            with st.form(f"edit_mission_form_{mission_id}"):
                e1, e2, e3 = st.columns([2, 1, 1])
                edit_name = e1.text_input("Mission Name *", value=mission["name"])
                type_options = [t.value for t in MissionType]
                edit_type = e2.selectbox(
                    "Mission Type *",
                    options=type_options,
                    index=type_options.index(mission["mission_type"]),
                )
                prio_options = [p.value for p in MissionPriority]
                edit_prio = e3.selectbox(
                    "Priority *",
                    options=prio_options,
                    index=prio_options.index(mission["priority"]),
                )
                edit_obj = st.text_input("Objective *", value=mission["objective"])
                edit_desc = st.text_area("Description", value=mission["description"], height=80)

                area_actions = ["Keep current search area"]
                if active_summary is not None:
                    area_actions.append("Use active Geospatial Search Area")
                if mission.get("search_area") is not None:
                    area_actions.append("Clear associated search area")
                area_action = st.radio("Search Area Association", options=area_actions)

                save_edit = st.form_submit_button("Save Changes", disabled=not client.available)
                if save_edit:
                    new_area = None
                    clear_area = False
                    if area_action == "Use active Geospatial Search Area" and active_search_area is not None:
                        new_area = copy.deepcopy(active_search_area)
                    elif area_action == "Clear associated search area":
                        clear_area = True

                    try:
                        upd_payload = MissionUpdate(
                            name=edit_name,
                            description=edit_desc,
                            mission_type=MissionType(edit_type),
                            objective=edit_obj,
                            priority=MissionPriority(edit_prio),
                            search_area=new_area,
                            clear_search_area=clear_area,
                        )
                    except ValueError as exc:
                        st.error(f"Validation error: {exc}")
                        return

                    updated, err = client.update_mission(mission_id, upd_payload)
                    if err:
                        st.error(err)
                    elif updated is not None:
                        st.session_state["mission_flash_success"] = f"Mission `{mission_id}` updated."
                        st.rerun()

    # Delete Mission with Confirmation
    with st.container(border=True):
        if st.session_state.get("confirm_delete_mission_id") == mission_id:
            st.warning(f"Confirm permanent deletion of mission `{mission_id}` ({mission['name']})?")
            d1, d2 = st.columns(2)
            if d1.button("Confirm Delete", key=f"confirm_del_{mission_id}", type="primary", use_container_width=True, disabled=not client.available):
                deleted, err = client.delete_mission(mission_id)
                if err:
                    st.error(err)
                elif deleted:
                    st.session_state["confirm_delete_mission_id"] = None
                    st.session_state["selected_mission_id"] = None
                    st.session_state["mission_flash_success"] = f"Mission `{mission_id}` deleted."
                    st.rerun()
            if d2.button("Cancel", key=f"cancel_del_{mission_id}", use_container_width=True):
                st.session_state["confirm_delete_mission_id"] = None
                st.rerun()
        else:
            if st.button("🗑️ Delete Mission", key=f"req_del_{mission_id}", disabled=not client.available):
                st.session_state["confirm_delete_mission_id"] = mission_id
                st.rerun()


def draw_mission_management(api_base_url: str, fetch_api) -> None:
    """Render the full Phase 5 Mission Management workspace."""
    _init_mission_ui_state()
    flash_msg = st.session_state.get("mission_flash_success")
    if flash_msg:
        st.success(flash_msg)
        st.session_state["mission_flash_success"] = None

    client = MissionClient(api_base_url=api_base_url, session_state=st.session_state)

    active_search_area = st.session_state.get("search_area")
    active_summary = _render_active_geospatial_status(active_search_area)

    create_panel = st.container()

    st.subheader("📂 Mission Registry")
    f1, f2, f3, f4 = st.columns([1, 1, 1, 2])
    with f1:
        filter_status = remembered_selectbox("Filter Status", ["All"] + [s.value for s in MissionStatus],
                                             key="mission_filter_status", default="All")
    with f2:
        filter_type = remembered_selectbox("Filter Type", ["All"] + [t.value for t in MissionType],
                                           key="mission_filter_type", default="All")
    with f3:
        filter_priority = remembered_selectbox("Filter Priority", ["All"] + [p.value for p in MissionPriority],
                                               key="mission_filter_priority", default="All")
    with f4:
        search_text = remembered_text_input("Search Missions", key="mission_filter_query")

    # The widget triggers a rerun and a fresh registry probe.
    st.button("Refresh Mission Registry")
    params = {
        key: value
        for key, value in (
            ("status", None if filter_status == "All" else filter_status),
            ("mission_type", None if filter_type == "All" else filter_type),
            ("priority", None if filter_priority == "All" else filter_priority),
            ("q", search_text.strip()),
        )
        if value
    }
    filtered_missions, error = client.list_missions(params)
    with create_panel:
        _render_create_mission_form(client, active_search_area, active_summary)

    if error:
        st.error(error)
        st.caption("Mission records and write controls are unavailable. Refresh the registry to reconnect.")
        return
    if not client.available:
        st.caption("Mission writes are paused. Refresh the registry to reconnect.")
        return
    st.caption("Mission records persist in SQLite mode. In-memory workspaces clear the registry on backend restart.")
    if not filtered_missions:
        st.info("No missions match the current filters." if params else "No missions exist yet.")
        return

    mission_map = {m["mission_id"]: m for m in filtered_missions}
    labels = distinct_labels({
        m["mission_id"]: f"{m['name']} · {m['status']} · {m['priority']} · {m['mission_type']}"
        for m in filtered_missions
    })
    selected_id = remembered_selectbox(
        "Select Mission", list(mission_map), key="mission_record_picker",
        saved_key="selected_mission_id", format_func=labels.__getitem__,
    )
    if selected_id is None:
        st.info("Select a mission to view its details and available actions.")
        return

    _render_mission_details(
        client=client,
        mission=mission_map[selected_id],
        active_search_area=active_search_area,
        active_summary=active_summary,
    )
    with st.expander("Mission planning history"):
        history = mission_map[selected_id].get("history", [])
        if history:
            st.dataframe(history, hide_index=True, column_order=("timestamp", "event", "previous_status", "status"))
        else:
            st.caption("No lifecycle events were recorded for this mission.")
    snapshot = fetch_coordination(fetch_api)
    if snapshot is not None:
        render_assignment_controls(fetch_api, snapshot, mission_id=selected_id)
        st.caption("After assigning UAVs, open Geospatial Coverage to manage their fictional regions.")
        render_assignment_history(snapshot, mission_id=selected_id)
