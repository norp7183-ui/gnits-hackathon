"""Reusable Mission Management UI component for the AURORA frontend (Phase 5).

Separates UI rendering from mission business logic:
- Delegates validation, lifecycle state transitions, and storage to
  the FastAPI `/api/missions` endpoints when the backend is reachable, with
  an automatic in-memory `MissionManager` session fallback when offline.
- Integrates read-only with Phase 4's `st.session_state['search_area']` via
  `src.geo.utils.summarize_polygon`.
"""

from __future__ import annotations

import copy
import json
from typing import Any, Dict, List, Optional, Tuple
import requests
import streamlit as st

from src.geo.utils import summarize_polygon
from src.mission.models import (
    MissionCreate,
    MissionPriority,
    MissionStatus,
    MissionType,
    MissionUpdate,
)
from src.mission.service import (
    MissionLifecycleError,
    MissionManager,
    MissionNotFoundError,
    MissionValidationError,
)


def _init_mission_ui_state() -> None:
    """Initialize UI-only session keys for Mission Management."""
    if "local_mission_manager" not in st.session_state:
        st.session_state["local_mission_manager"] = MissionManager()
    if "selected_mission_id" not in st.session_state:
        st.session_state["selected_mission_id"] = None
    if "confirm_delete_mission_id" not in st.session_state:
        st.session_state["confirm_delete_mission_id"] = None
    if "mission_flash_success" not in st.session_state:
        st.session_state["mission_flash_success"] = None


def _serialize_local_mission(manager: MissionManager, mission: Any) -> Dict[str, Any]:
    """Serialize a local Mission model to match the REST API response schema."""
    data = mission.model_dump(mode="json")
    readiness = manager.evaluate_readiness(mission)
    allowed = [s.value for s in manager.get_valid_transitions(mission.status)]
    data["readiness"] = readiness.model_dump()
    data["allowed_transitions"] = allowed
    return data


def _extract_error_detail(response: requests.Response) -> str:
    """Extract readable validation message from FastAPI error payload."""
    try:
        payload = response.json()
        if isinstance(payload, dict) and "detail" in payload:
            detail = payload["detail"]
            return detail if isinstance(detail, str) else json.dumps(detail)
    except Exception:
        pass
    return f"HTTP {response.status_code}: {response.text or 'Request failed'}"


class MissionClient:
    """Thin client talking to FastAPI `/api/missions` with offline session fallback."""

    def __init__(self, api_base_url: str, backend_online: bool, timeout: float = 3.0) -> None:
        self.api_base_url = api_base_url.rstrip("/")
        self.backend_online = backend_online
        self.timeout = timeout

    def _local_manager(self) -> MissionManager:
        _init_mission_ui_state()
        return st.session_state["local_mission_manager"]

    def list_missions(
        self,
        status: Optional[str] = None,
        mission_type: Optional[str] = None,
        priority: Optional[str] = None,
        search_query: Optional[str] = None,
    ) -> Tuple[List[Dict[str, Any]], bool, Optional[str]]:
        """Return ``(missions, using_backend, error_message)``."""
        if self.backend_online:
            params: Dict[str, str] = {}
            if status:
                params["status"] = status
            if mission_type:
                params["mission_type"] = mission_type
            if priority:
                params["priority"] = priority
            if search_query and search_query.strip():
                params["q"] = search_query.strip()
            try:
                resp = requests.get(
                    f"{self.api_base_url}/api/missions",
                    params=params,
                    timeout=self.timeout,
                )
                resp.raise_for_status()
                return resp.json().get("missions", []), True, None
            except requests.RequestException:
                pass

        mgr = self._local_manager()
        missions = mgr.list_missions(
            status=MissionStatus(status) if status else None,
            mission_type=MissionType(mission_type) if mission_type else None,
            priority=MissionPriority(priority) if priority else None,
            search_query=search_query,
        )
        return [_serialize_local_mission(mgr, m) for m in missions], False, None

    def create_mission(self, payload: MissionCreate) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
        """Create a mission via API or offline fallback; return ``(mission_dict, error)``."""
        if self.backend_online:
            try:
                resp = requests.post(
                    f"{self.api_base_url}/api/missions",
                    json=payload.model_dump(mode="json"),
                    timeout=self.timeout,
                )
                if resp.status_code >= 400:
                    return None, _extract_error_detail(resp)
                return resp.json(), None
            except requests.RequestException:
                pass

        mgr = self._local_manager()
        try:
            created = mgr.create_mission(payload)
            return _serialize_local_mission(mgr, created), None
        except MissionValidationError as exc:
            return None, str(exc)

    def update_mission(
        self, mission_id: str, payload: MissionUpdate
    ) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
        """Update an existing mission; return ``(mission_dict, error)``."""
        if self.backend_online:
            try:
                resp = requests.put(
                    f"{self.api_base_url}/api/missions/{mission_id}",
                    json=payload.model_dump(mode="json"),
                    timeout=self.timeout,
                )
                if resp.status_code >= 400:
                    return None, _extract_error_detail(resp)
                return resp.json(), None
            except requests.RequestException:
                pass

        mgr = self._local_manager()
        try:
            updated = mgr.update_mission(mission_id, payload)
            return _serialize_local_mission(mgr, updated), None
        except (MissionNotFoundError, MissionValidationError, MissionLifecycleError) as exc:
            return None, str(exc)

    def transition_status(
        self, mission_id: str, target_status: MissionStatus
    ) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
        """Transition mission lifecycle status; return ``(mission_dict, error)``."""
        if self.backend_online:
            try:
                resp = requests.post(
                    f"{self.api_base_url}/api/missions/{mission_id}/status",
                    json={"status": target_status.value},
                    timeout=self.timeout,
                )
                if resp.status_code >= 400:
                    return None, _extract_error_detail(resp)
                return resp.json(), None
            except requests.RequestException:
                pass

        mgr = self._local_manager()
        try:
            updated = mgr.transition_status(mission_id, target_status)
            return _serialize_local_mission(mgr, updated), None
        except (MissionNotFoundError, MissionValidationError, MissionLifecycleError) as exc:
            return None, str(exc)

    def delete_mission(self, mission_id: str) -> Tuple[bool, Optional[str]]:
        """Delete a mission by ID; return ``(deleted, error)``."""
        if self.backend_online:
            try:
                resp = requests.delete(
                    f"{self.api_base_url}/api/missions/{mission_id}",
                    timeout=self.timeout,
                )
                if resp.status_code >= 400:
                    return False, _extract_error_detail(resp)
                return True, None
            except requests.RequestException:
                pass

        mgr = self._local_manager()
        try:
            mgr.delete_mission(mission_id)
            return True, None
        except MissionNotFoundError as exc:
            return False, str(exc)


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


def _render_create_mission_form(
    client: MissionClient,
    active_search_area: Optional[Dict[str, Any]],
    active_summary: Optional[Dict[str, Any]],
) -> None:
    """Render the Mission Creation form and handle submission."""
    with st.expander("➕ Create New Mission", expanded=True):
        with st.form("create_mission_form", clear_on_submit=False):
            c1, c2, c3 = st.columns([2, 1, 1])
            name = c1.text_input("Mission Name *", placeholder="e.g., Flood Zone Sector-A Survey")
            mission_type = c2.selectbox(
                "Mission Type *",
                options=[t.value for t in MissionType],
            )
            priority = c3.selectbox(
                "Priority *",
                options=[p.value for p in MissionPriority],
                index=1,
            )
            objective = st.text_input(
                "Mission Objective *",
                placeholder="e.g., Locate stranded individuals and map road blockages",
            )
            description = st.text_area(
                "Description (required before marking Ready)",
                placeholder="Operational notes, target objects, and safety boundaries...",
                height=80,
            )
            attach_area = st.checkbox(
                "Attach current Geospatial Search Area",
                value=active_summary is not None,
                disabled=active_summary is None,
            )

            submitted = st.form_submit_button("Create Mission", type="primary")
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

                created, err = client.create_mission(payload)
                if err:
                    st.error(err)
                elif created is not None:
                    st.session_state["selected_mission_id"] = created["mission_id"]
                    st.session_state["confirm_delete_mission_id"] = None
                    st.session_state["mission_flash_success"] = (
                        f"Mission `{created['mission_id']}` created in Draft status."
                    )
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
    st.caption(
        f"Created: `{mission['created_at']}` · Last Updated: `{mission['updated_at']}` · "
        "Persistence: Temporary in-memory state (no database)"
    )

    if status_val in {MissionStatus.IN_PROGRESS.value, MissionStatus.COMPLETED.value}:
        st.info(
            "🧪 **Planning Lifecycle Only:** In Phase 5, `In Progress` and `Completed` reflect "
            "mission-plan status only. Virtual UAV flight simulation begins in Phase 6."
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
    with st.container(border=True):
        st.markdown("**Mission Lifecycle Transition**")
        if not allowed_transitions:
            st.caption(f"No further lifecycle transitions available from `{status_val}`.")
        else:
            t_col1, t_col2 = st.columns([2, 1])
            target_choice = t_col1.selectbox(
                "Next Status",
                options=allowed_transitions,
                key=f"transition_select_{mission_id}",
            )
            if t_col2.button("Apply Status", key=f"transition_btn_{mission_id}", use_container_width=True):
                updated, err = client.transition_status(mission_id, MissionStatus(target_choice))
                if err:
                    st.error(err)
                elif updated is not None:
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

                save_edit = st.form_submit_button("Save Changes")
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
            if d1.button("Confirm Delete", key=f"confirm_del_{mission_id}", type="primary", use_container_width=True):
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
            if st.button("🗑️ Delete Mission", key=f"req_del_{mission_id}"):
                st.session_state["confirm_delete_mission_id"] = mission_id
                st.rerun()


def draw_mission_management(api_base_url: str, backend_online: bool) -> None:
    """Render the full Phase 5 Mission Management workspace."""
    _init_mission_ui_state()
    flash_msg = st.session_state.get("mission_flash_success")
    if flash_msg:
        st.success(flash_msg)
        st.session_state["mission_flash_success"] = None

    client = MissionClient(api_base_url=api_base_url, backend_online=backend_online)

    active_search_area = st.session_state.get("search_area")
    active_summary = _render_active_geospatial_status(active_search_area)

    _render_create_mission_form(client, active_search_area, active_summary)

    st.subheader("📂 Mission Registry")
    f1, f2, f3, f4 = st.columns([1, 1, 1, 2])
    filter_status = f1.selectbox("Filter Status", options=["All"] + [s.value for s in MissionStatus])
    filter_type = f2.selectbox("Filter Type", options=["All"] + [t.value for t in MissionType])
    filter_priority = f3.selectbox("Filter Priority", options=["All"] + [p.value for p in MissionPriority])
    search_text = f4.text_input("Search Missions", placeholder="Search ID, name, objective...")

    all_missions, using_backend, _ = client.list_missions()
    if not using_backend:
        st.caption("⚠️ Backend API offline — missions are stored in temporary Streamlit session state.")
    else:
        st.caption("Connected to AURORA FastAPI backend (temporary in-memory storage; no database).")

    if (
        filter_status == "All"
        and filter_type == "All"
        and filter_priority == "All"
        and not search_text.strip()
    ):
        filtered_missions = all_missions
    else:
        filtered_missions, _, _ = client.list_missions(
            status=None if filter_status == "All" else filter_status,
            mission_type=None if filter_type == "All" else filter_type,
            priority=None if filter_priority == "All" else filter_priority,
            search_query=search_text,
        )

    if not all_missions:
        st.info("📭 No missions exist yet. Create a mission above to begin planning.")
        return

    if not filtered_missions:
        st.info("🔍 No missions match the current filters.")
        return

    mission_map = {m["mission_id"]: m for m in filtered_missions}
    labels = {
        m["mission_id"]: (
            f"{m['mission_id']} — {m['name']} "
            f"[{m['status']} | {m['priority']} | {m['mission_type']}]"
        )
        for m in filtered_missions
    }

    current_id = st.session_state.get("selected_mission_id")
    if current_id not in mission_map:
        current_id = filtered_missions[0]["mission_id"]
        st.session_state["selected_mission_id"] = current_id

    selected_id = st.selectbox(
        f"Select Mission ({len(filtered_missions)} shown)",
        options=list(mission_map.keys()),
        index=list(mission_map.keys()).index(current_id),
        format_func=lambda mid: labels[mid],
    )
    st.session_state["selected_mission_id"] = selected_id

    _render_mission_details(
        client=client,
        mission=mission_map[selected_id],
        active_search_area=active_search_area,
        active_summary=active_summary,
    )
