"""AURORA Centralized Web Dashboard (Phase 3 Foundation)."""

import os
from typing import Any, Dict, Optional, Tuple

import requests
import streamlit as st
from dotenv import load_dotenv
from frontend.coverage_component import draw_coverage
from frontend.fleet_component import draw_virtual_fleet
from frontend.map_component import draw_interactive_map
from frontend.media_component import render_media_analysis
from frontend.mission_component import draw_mission_management
from frontend.simulation_component import draw_simulation

load_dotenv()

API_BASE_URL = os.getenv("API_BASE_URL", "http://127.0.0.1:8000")
DEFAULT_LAT = float(os.getenv("DEFAULT_LAT", "17.4126"))
DEFAULT_LON = float(os.getenv("DEFAULT_LON", "78.3977"))

st.set_page_config(
    page_title="AURORA — UAV Mission Intelligence Platform",
    page_icon="🛸",
    layout="wide",
    initial_sidebar_state="expanded",
)

def fetch_api(
    endpoint: str,
    timeout: float = 3.0,
    *,
    method: str = "GET",
    payload: Optional[Dict[str, Any]] = None,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    """Call a backend API endpoint and return (json_data, error_message)."""
    url = f"{API_BASE_URL}{endpoint}"
    try:
        response = requests.request(method, url, json=payload, timeout=timeout)
        response.raise_for_status()
        return ({} if response.status_code == 204 else response.json()), None
    except requests.exceptions.ConnectionError:
        return None, (
            f"Cannot connect to AURORA backend at `{API_BASE_URL}`. "
            "Start it with `.\\scripts\\start-aurora.ps1` or `uvicorn src.app:app --reload`."
        )
    except requests.exceptions.Timeout:
        message = f"Request to `{url}` timed out after {timeout:.0f}s."
        if method != "GET":
            message += " Refresh the page to check whether the change was applied."
        return None, message
    except requests.exceptions.HTTPError as exc:
        response = exc.response
        try:
            detail = response.json().get("detail")
        except (ValueError, AttributeError):
            detail = None
        if isinstance(detail, list):
            detail = " ".join(
                f"{item['loc'][-1]}: {item['msg']}" for item in detail
                if isinstance(item, dict) and item.get("loc") and item.get("msg")
            )
        return None, f"API error (HTTP {response.status_code}): {detail or response.reason}"
    except requests.exceptions.RequestException as exc:
        return None, f"Backend request failed: {exc}"

def render_sidebar(health_data: Optional[Dict[str, Any]], health_err: Optional[str]) -> str:
    """Render sidebar navigation and live backend connection status. Added \"Dashboard\" as primary navigation entry."""
    st.sidebar.title("🛸 AURORA")
    st.sidebar.caption(
        "AI-Powered Autonomous UAV Mission Planning, Coordination & Geospatial Intelligence"
    )
    st.sidebar.info("🧪 Software simulation only. Synthetic values are labelled [SIM].")

    page = st.sidebar.radio(
        "Navigation",
        options=[
            "Dashboard",
            "Video Analysis",
            "UAV Simulation",
            "Virtual UAV Fleet",
            "Geospatial Intelligence",
            "Geospatial Coverage [SIM]",
            "Mission Management",
        ],
        index=0,
    )

    st.sidebar.divider()
    st.sidebar.subheader("Backend Connection")
    if health_data:
        st.sidebar.success(f"Connected (`{health_data.get('status', 'ok')}`)")
        st.sidebar.caption(f"Version: {health_data.get('version', '0.3.0')}")
    else:
        st.sidebar.error("Backend Offline")
        if health_err:
            st.sidebar.caption(health_err)

    if st.sidebar.button("Refresh Connection", use_container_width=True):
        st.rerun()

    return page

def render_dashboard(health_data: Optional[Dict[str, Any]]) -> None:
    st.title("🛸 AURORA Dashboard")
    if health_data is None:
        st.error("Backend offline. Workspace counts and model readiness are unavailable.")
        return

    st.button("Refresh overview")
    st.caption("Backend connected · " + {
        "sqlite_ready": "SQLite available", "sqlite_unavailable": "SQLite unavailable",
        "in_memory": "Temporary memory workspace",
    }.get(health_data.get("database"), "Database status unavailable"))
    overview, error = fetch_api("/api/overview")
    if error:
        st.warning(f"Workspace overview unavailable. {error}")
    else:
        st.subheader("Mission planning")
        st.metric("Mission records", overview["mission_count"])
        st.write(" · ".join(f"{status} {count}" for status, count in overview["missions_by_status"].items()))

        st.subheader("Virtual fleet and safety [SIM]")
        for col, label, value in zip(st.columns(4), ("Virtual UAVs", "Available", "Assigned", "Running sessions"),
                                     (overview["virtual_uavs"], overview["available_uavs"], overview["assigned_uavs"],
                                      overview["playback_by_status"]["running"]), strict=True):
            col.metric(label, value)
        battery = overview["playback_mean_battery"]
        if battery is None:
            st.caption("No running or paused playback samples for link and battery indicators.")
        else:
            links = " · ".join(f"{key.title()} {count}" for key, count in overview["communication"].items())
            st.caption(f"[SIM] Playback battery mean {battery:g}% · Links {links}")
        st.write(f"[SIM] Incidents {overview['active_incidents']} active · {overview['acknowledged_incidents']} acknowledged · "
                 f"{overview['resolved_incidents']} resolved")
        st.write(f"[SIM] Unresolved severity {overview['unresolved_warnings']} warning · "
                 f"{overview['unresolved_critical']} critical · {overview['running_safety_demonstrations']} safety walkthroughs running")
        st.subheader("Recent activity")
        if overview["recent_activity"]:
            st.dataframe([{"Time (UTC)": event["timestamp"], "Source": event["source"], "Mission": event["mission_id"],
                           "Activity": event["event"].replace("_", " ")} for event in overview["recent_activity"]], hide_index=True)
        else:
            st.info("No recorded workspace activity.")

    st.subheader("Environmental model readiness")
    catalog, error = fetch_api("/api/analysis/jobs/models", timeout=8)
    if error:
        st.warning(f"Model readiness unavailable. {error}")
    else:
        for entry in catalog["models"]:
            descriptor = entry["descriptor"]
            readiness = entry["availability"].replace("_", " ")
            st.write(f"{descriptor['identity']['name']} · {readiness} · {descriptor['validation']}")

def render_geospatial_intelligence(health_data: Optional[Dict[str, Any]]) -> None:
    """Interactive Geospatial Map view."""
    st.header("🗺️ Geospatial Intelligence")
    st.caption("Select a geographic area and attach it to a mission plan. Fictional board progress is shown on the Coverage page.")
    # Determine map centre – backend may provide, otherwise defaults.
    center = (health_data or {}).get("map_center", {"lat": DEFAULT_LAT, "lon": DEFAULT_LON})
    lat = center.get("lat", DEFAULT_LAT)
    lon = center.get("lon", DEFAULT_LON)
    if health_data is None:
        st.warning("Backend offline. The area draft stays local until it is attached to a mission.")
    st.caption("Interactive map assets and street tiles require internet access. Use the offline vertex editor when they are unavailable.")
    draw_interactive_map(center=[lat, lon], zoom=14)

def render_mission_management() -> None:
    """Mission Management & Application Scenarios view."""
    st.header("📋 Mission Management")
    st.caption(
        "Create and review civilian mission plans, including attached areas from Geospatial Intelligence."
    )
    draw_mission_management(api_base_url=API_BASE_URL, fetch_api=fetch_api)


def main() -> None:
    """Render the AURORA dashboard."""
    with st.spinner("Connecting to AURORA backend..."):
        health_data, health_err = fetch_api("/api/health")
    page = render_sidebar(health_data, health_err)
    if page != "Geospatial Intelligence" and st.session_state.get("search_area") is not None:
        st.session_state["geo_map_needs_sync"] = True
    if page == "Dashboard":
        render_dashboard(health_data)
    elif page == "Video Analysis":
        render_media_analysis(API_BASE_URL)
    elif page == "UAV Simulation":
        draw_simulation(fetch_api, online=health_data is not None)
    elif page == "Virtual UAV Fleet":
        draw_virtual_fleet(fetch_api)
    elif page == "Geospatial Intelligence":
        render_geospatial_intelligence(health_data)
    elif page == "Geospatial Coverage [SIM]":
        draw_coverage(fetch_api)
    elif page == "Mission Management":
        render_mission_management()

if __name__ == "__main__":
    main()
