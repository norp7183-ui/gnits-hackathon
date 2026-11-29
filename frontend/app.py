"""AURORA Centralized Web Dashboard (Phase 3 Foundation)."""

import os
from typing import Any, Dict, Optional, Tuple

import folium
import requests
import streamlit as st
from dotenv import load_dotenv
from streamlit_folium import st_folium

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


def fetch_api(endpoint: str, timeout: float = 3.0) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    """Call a backend API endpoint and return (json_data, error_message)."""
    url = f"{API_BASE_URL}{endpoint}"
    try:
        response = requests.get(url, timeout=timeout)
        response.raise_for_status()
        return response.json(), None
    except requests.exceptions.ConnectionError:
        return None, (
            f"Cannot connect to AURORA backend at `{API_BASE_URL}`. "
            "Start it with `.\scripts\start-aurora.ps1` or `uvicorn src.app:app --reload`."
        )
    except requests.exceptions.Timeout:
        return None, f"Request to `{url}` timed out after {timeout:.0f}s."
    except requests.exceptions.RequestException as exc:
        return None, f"Backend request failed: {exc}"


def render_sidebar(health_data: Optional[Dict[str, Any]], health_err: Optional[str]) -> str:
    """Render sidebar navigation and live backend connection status.
    Added "Dashboard" as primary navigation entry.
    """
    st.sidebar.title("🛸 AURORA")
    st.sidebar.caption(
        "AI-Powered Autonomous UAV Mission Planning, Coordination & Geospatial Intelligence"
    )
    st.sidebar.info("🧪 **Software Simulation Only**\\nNo physical drones connected. Simulated values are labelled `[SIM]`.")

    page = st.sidebar.radio(
        "Navigation",
        options=[
            "Dashboard",
            "Video Analysis",
            "UAV Simulation",
            "Geospatial Intelligence",
            "Mission Management",
        ],
        index=0,
    )

    st.sidebar.divider()
    st.sidebar.subheader("Backend Connection")
    if health_data:
        st.sidebar.success(f"Connected (`{health_data.get('status', 'ok')}`)")
        st.sidebar.caption(f"Phase: {health_data.get('phase', 'Phase 3')}")
        st.sidebar.caption(f"Version: {health_data.get('version', '0.3.0')}")
    else:
        st.sidebar.error("Backend Offline")
        if health_err:
            st.sidebar.caption(health_err)

    if st.sidebar.button("Refresh Connection", use_container_width=True):
        st.rerun()

    return page
    """Render sidebar navigation and live backend connection status."""
    st.sidebar.title("🛸 AURORA")
    st.sidebar.caption(
        "AI-Powered Autonomous UAV Mission Planning, Coordination & Geospatial Intelligence"
    )
    st.sidebar.info("🧪 **Software Simulation Only**\nNo physical drones connected. Simulated values are labelled `[SIM]`.")

    page = st.sidebar.radio(
        "Navigation",
        options=[
            "Video Analysis",
            "UAV Simulation",
            "Geospatial Intelligence",
            "Mission Management",
        ],
        index=0,
    )

    st.sidebar.divider()
    st.sidebar.subheader("Backend Connection")
    if health_data:
        st.sidebar.success(f"Connected (`{health_data.get('status', 'ok')}`)")
        st.sidebar.caption(f"Phase: {health_data.get('phase', 'Phase 3')}")
        st.sidebar.caption(f"Version: {health_data.get('version', '0.3.0')}")
    else:
        st.sidebar.error("Backend Offline")
        if health_err:
            st.sidebar.caption(health_err)

    if st.sidebar.button("Refresh Connection", use_container_width=True):
        st.rerun()

    return page


def render_dashboard(health_data: Optional[Dict[str, Any]]) -> None:
    """Render the main dashboard overview.
    Uses a dark navy theme with blue accents. All data shown is placeholder or [SIM].
    """
    # Apply dark navy theme via custom CSS (Streamlit limited, but we can set background colors)
    st.markdown("""
    <style>
    .stApp {
        background-color: #0a1a2a;
        color: #e0e7ff;
    }
    .sidebar .sidebar-content {
        background-color: #081822;
    }
    .card {
        background-color: #11233d;
        border-radius: 8px;
        padding: 12px;
        margin-bottom: 12px;
    }
    </style>
    """, unsafe_allow_html=True)

    st.title("🛸 AURORA Dashboard")
    st.caption("Software‑only simulation platform – all telemetry labelled `[SIM]`.")

    # System health indicators
    if health_data:
        col1, col2, col3 = st.columns(3)
        col1.metric("Backend", health_data.get('status', 'unknown').upper())
        col2.metric("Phase", health_data.get('phase', 'Phase 3'))
        col3.metric("Version", health_data.get('version', '0.3.0'))
    else:
        st.error("Unable to fetch backend health data.")

    st.subheader("Mission Summary")
    # Placeholder mission cards (4 scenarios)
    mission_scenarios = ["Search & Rescue", "Disaster Assessment", "Geospatial Mapping", "Aerial Recon"]
    cols = st.columns(4)
    for idx, name in enumerate(mission_scenarios):
        with cols[idx]:
            st.markdown(f"""
            <div class='card'>
            <strong>{name}</strong><br/>
            Status: <em>[SIM] idle</em><br/>
            UAVs Assigned: <em>[SIM] 0</em>
            </div>
            """, unsafe_allow_html=True)

    st.subheader("UAV Status Overview")
    # Placeholder UAV metrics
    uav_metrics = {
        "Active UAVs": 0,
        "Battery Avg": "N/A",
        "Altitude Avg": "N/A",
        "Speed Avg": "N/A",
    }
    cols = st.columns(len(uav_metrics))
    for (col, (label, value)) in zip(cols, uav_metrics.items()):
        col.metric(label, f"{value} [SIM]")

    st.subheader("Recent Activity")
    st.info("No activity yet – simulated data will appear here once the UAV simulation runs.")
    
    # Keep a visual separator
    st.markdown("---")
 -> None:
    """Mode A — Pre-recorded Video & Image Analysis view."""
    st.header("🎥 Video Analysis (Mode A — Pre-recorded)")
    st.caption("Upload pre-recorded drone videos or images for frame-by-frame AI object detection.")

    with st.spinner("Checking video analysis service..."):
        video_data, video_err = fetch_api("/api/video/status")
        det_data, det_err = fetch_api("/api/detections")

    if video_err:
        st.error(video_err)
        return

    col1, col2 = st.columns([1, 1])
    with col1:
        st.subheader("Media Ingestion")
        st.info(
            "📭 **Empty State:** Video upload and OpenCV frame extraction will be enabled in **Phase 4**.\n\n"
            f"Backend status: `{video_data.get('message', 'Pending Phase 4')}`"
        )
        st.file_uploader(
            "Upload drone image or video (enabled in Phase 4)",
            type=["mp4", "avi", "mov", "jpg", "jpeg", "png"],
            disabled=True,
            help="File processing pipeline is scheduled for Phase 4.",
        )

    with col2:
        st.subheader("AI Detection Results")
        if det_err:
            st.error(det_err)
        elif not det_data or det_data.get("count", 0) == 0:
            st.info(
                "📭 **No detections yet.**\n\n"
                "YOLOv8 object detection will be integrated in **Phase 5**. "
                "No fake or placeholder detections are generated."
            )


def render_uav_simulation() -> None:
    """Mode B — Simulated Live UAV Operations view."""
    st.header("🛰️ UAV Simulation `[SIM]` (Mode B)")
    st.caption("Simulated multi-UAV fleet telemetry, battery, altitude, speed, and mission state.")
    st.warning("⚠️ **[SIM] Notice:** All UAV positions, telemetry, and statuses in this view are software-simulated.")

    with st.spinner("Loading simulated UAV fleet state..."):
        drones_data, drones_err = fetch_api("/api/drones")
        mission_data, mission_err = fetch_api("/api/mission/status")

    if drones_err:
        st.error(drones_err)
        return

    c1, c2, c3, c4 = st.columns(4)
    c1.metric("[SIM] Active UAVs", drones_data.get("count", 0))
    c2.metric("[SIM] Mission State", (mission_data or {}).get("status", "idle").upper())
    c3.metric("[SIM] Area Coverage", f"{(mission_data or {}).get('coverage_pct', 0.0):.1f}%")
    c4.metric("Hardware Link", "None (Software Sim)")

    st.subheader("Simulation Controls")
    ctrl1, ctrl2, ctrl3, ctrl4 = st.columns(4)
    ctrl1.button("Start", disabled=True, use_container_width=True, help="Enabled in Phase 7/8")
    ctrl2.button("Pause", disabled=True, use_container_width=True, help="Enabled in Phase 7/8")
    ctrl3.button("Resume", disabled=True, use_container_width=True, help="Enabled in Phase 7/8")
    ctrl4.button("Stop", disabled=True, use_container_width=True, help="Enabled in Phase 7/8")

    st.subheader("[SIM] Fleet Telemetry")
    if not drones_data.get("drones"):
        st.info(
            "📭 **Empty Fleet:** No simulated UAVs deployed yet.\n\n"
            f"{drones_data.get('message', '')}"
        )


def render_geospatial_intelligence(health_data: Optional[Dict[str, Any]]) -> None:
    """Interactive Geospatial Map view."""
    st.header("🗺️ Geospatial Intelligence `[SIM]`")
    st.caption("Interactive OpenStreetMap / Leaflet view for search grids, `[SIM]` UAV positions, and detections.")

    center = (health_data or {}).get("map_center", {"lat": DEFAULT_LAT, "lon": DEFAULT_LON})
    lat = center.get("lat", DEFAULT_LAT)
    lon = center.get("lon", DEFAULT_LON)

    with st.spinner("Loading geospatial layers..."):
        drones_data, drones_err = fetch_api("/api/drones")
        det_data, det_err = fetch_api("/api/detections")

    if drones_err or det_err:
        st.warning("Backend offline — displaying base map centered on default coordinates.")

    fmap = folium.Map(location=[lat, lon], zoom_start=14, tiles="OpenStreetMap")
    folium.Marker(
        [lat, lon],
        popup="AURORA Base Operations Center [SIM Reference]",
        tooltip="Operations Base [SIM]",
        icon=folium.Icon(color="blue", icon="info-sign"),
    ).add_to(fmap)

    st_folium(fmap, width=None, height=480, returned_objects=[])

    col1, col2 = st.columns(2)
    col1.info(f"**[SIM] UAV Markers:** {(drones_data or {}).get('count', 0)} active")
    col2.info(f"**Detection Pins:** {(det_data or {}).get('count', 0)} recorded")


def render_mission_management() -> None:
    """Mission Management & Application Scenarios view."""
    st.header("📋 Mission Management")
    st.caption("Configure application scenarios, inspect mission status, and view mission history.")

    with st.spinner("Loading mission scenarios and status..."):
        scenarios_data, scenarios_err = fetch_api("/api/mission/scenarios")
        status_data, status_err = fetch_api("/api/mission/status")

    if scenarios_err:
        st.error(scenarios_err)
        return

    scenarios = scenarios_data.get("scenarios", [])
    if not scenarios:
        st.info("📭 No mission scenarios returned by backend.")
    else:
        st.subheader("Supported Application Scenarios")
        cols = st.columns(2)
        for idx, sc in enumerate(scenarios):
            with cols[idx % 2]:
                with st.container(border=True):
                    st.markdown(f"**{sc['name']}**")
                    st.caption(sc["description"])
                    targets = ", ".join(sc.get("priority_targets", []))
                    st.markdown(f"*Priority targets:* `{targets}`")

    st.subheader("Active Mission & History")
    if status_err:
        st.error(status_err)
    else:
        st.info(
            f"📭 **Mission State:** `{status_data.get('status', 'idle').upper()}` — "
            f"{status_data.get('message', '')}"
        )


def main() -> None:
    """Render the AURORA dashboard.
    Updated to include a dedicated "Dashboard" overview page.
    """
    with st.spinner("Connecting to AURORA backend..."):
        health_data, health_err = fetch_api("/api/health")

    page = render_sidebar(health_data, health_err)

    if page == "Dashboard":
        render_dashboard(health_data)
    elif page == "Video Analysis":
        render_video_analysis()
    elif page == "UAV Simulation":
        render_uav_simulation()
    elif page == "Geospatial Intelligence":
        render_geospatial_intelligence(health_data)
    elif page == "Mission Management":
        render_mission_management()

    """Render the AURORA dashboard."""
    with st.spinner("Connecting to AURORA backend..."):
        health_data, health_err = fetch_api("/api/health")

    page = render_sidebar(health_data, health_err)

    if page == "Video Analysis":
        render_video_analysis()
    elif page == "UAV Simulation":
        render_uav_simulation()
    elif page == "Geospatial Intelligence":
        render_geospatial_intelligence(health_data)
    elif page == "Mission Management":
        render_mission_management()


if __name__ == "__main__":
    main()
