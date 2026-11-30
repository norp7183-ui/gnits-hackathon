# map_component.py
"""Reusable Folium map component for the AURORA frontend.

Provides:
- `draw_interactive_map` – renders a Folium map with Leaflet‑draw enabled,
  returns drawn polygon GeoJSON (or ``None``) via ``st.session_state['search_area']``.
- Marker management helpers (`add_marker`, `remove_marker`, `clear_markers`).

The component is deliberately lightweight and uses only in‑memory ``st.session_state`` –
no persistence or backend calls are required at this stage.
"""

import json
from typing import Any, Dict, List, Optional

import folium
from folium import plugins
import streamlit as st
from streamlit_folium import st_folium
import math

# ---------------------------------------------------------------------------
# Session‑state helpers
# ---------------------------------------------------------------------------

def _init_state() -> None:
    """Ensure required keys exist in ``st.session_state``.
    """
    if "search_area" not in st.session_state:
        st.session_state["search_area"] = None  # GeoJSON of drawn polygon
    if "map_markers" not in st.session_state:
        st.session_state["map_markers"] = {}  # id -> {lat, lon, label, icon}
    if "geo_map_key" not in st.session_state:
        st.session_state["geo_map_key"] = 0

# ---------------------------------------------------------------------------
# Marker management API
# ---------------------------------------------------------------------------

def add_marker(marker_id: str, lat: float, lon: float, label: str = "", icon: str = "info-sign") -> None:
    """Add or update a marker in the session state.

    Args:
        marker_id: Unique identifier for the marker.
        lat, lon: Geographic coordinates.
        label: Optional popup text.
        icon: Folium ``Icon`` name (default ``info-sign``).
    """
    _init_state()
    st.session_state["map_markers"][marker_id] = {
        "lat": lat,
        "lon": lon,
        "label": label,
        "icon": icon,
    }


def remove_marker(marker_id: str) -> None:
    """Remove a marker from the session state if it exists."""
    _init_state()
    st.session_state["map_markers"].pop(marker_id, None)


def clear_markers() -> None:
    """Remove all markers from the session state."""
    _init_state()
    st.session_state["map_markers"].clear()

# ---------------------------------------------------------------------------
# Helper: approximate area in km² for a polygon (simple planar approx)
# ---------------------------------------------------------------------------

def _approx_area_km2(coords: List[List[float]]) -> float:
    """Return an approximate area in square kilometres.

    ``coords`` are a list of ``[lon, lat]`` points (the first and last points may be equal).
    The calculation uses a cheap planar approximation with degree‑to‑metre conversion based
    on the average latitude. This is sufficient for a UI preview; it is **not** survey‑grade.
    """
    if not coords:
        return 0.0
    # Ensure closed polygon (first point == last point)
    if coords[0] != coords[-1]:
        coords = coords + [coords[0]]
    if len(coords) < 4:  # need at least 3 distinct vertices + closure
        return 0.0
    avg_lat = sum(pt[1] for pt in coords) / len(coords)
    m_per_deg_lat = 111_320.0
    m_per_deg_lon = 40_075_000.0 * math.cos(math.radians(avg_lat)) / 360.0
    xs = [pt[0] * m_per_deg_lon for pt in coords]
    ys = [pt[1] * m_per_deg_lat for pt in coords]
    area = 0.0
    n = len(xs)
    for i in range(n - 1):
        area += xs[i] * ys[i + 1] - xs[i + 1] * ys[i]
    return abs(area) / 2 / 1_000_000  # km²

# ---------------------------------------------------------------------------
# Map rendering with drawing support
# ---------------------------------------------------------------------------

def _draw_polygon_callback(returned_objects: Dict[str, Any]) -> None:
    """Callback executed after ``st_folium`` returns interaction data.

    The Leaflet‑draw plugin stores drawn objects under ``"all_drawings"``.
    We keep only the most recent polygon (if any) and store its GeoJSON in
    ``st.session_state['search_area']``. Handles missing or ``None`` data gracefully.
    """
    if not isinstance(returned_objects, dict):
        drawings = []
    else:
        drawings = returned_objects.get("all_drawings", []) or []
    polygon_geojson: Optional[Dict[str, Any]] = None
    for d in drawings:
        if isinstance(d, dict) and d.get("geometry", {}).get("type") == "Polygon":
            polygon_geojson = d
            break
    st.session_state["search_area"] = polygon_geojson


def draw_interactive_map(
    center: List[float] | None = None,
    zoom: int = 14,
    width: Optional[int] = None,
    height: Optional[int] = None,
) -> None:
    """Render an interactive Folium map with drawing and markers.

    The function updates ``st.session_state`` with drawn polygon and current
    markers. It also displays the stored polygon coordinates and a simple area
    estimate (approximate planar area in square kilometres).
    """
    _init_state()
    if center is None:
        center = [st.session_state.get("DEFAULT_LAT", 17.4126), st.session_state.get("DEFAULT_LON", 78.3977)]
    folium_map = folium.Map(location=center, zoom_start=zoom, tiles="OpenStreetMap")

    # Add existing markers from session state
    for mid, meta in st.session_state["map_markers"].items():
        folium.Marker(
            [meta["lat"], meta["lon"]],
            popup=meta.get("label", ""),
            tooltip=mid,
            icon=folium.Icon(color="red", icon=meta.get("icon", "info-sign")),
        ).add_to(folium_map)

    # Enable Leaflet‑draw (polygon only)
    draw = plugins.Draw(
        export=False,
        position="topleft",
        draw_options={
            "polyline": False,
            "rectangle": False,
            "circle": False,
            "circlemarker": False,
            "marker": False,
            "polygon": {
                "allowIntersection": False,
                "showArea": True,
                "drawError": {"color": "#e1e100", "message": "Intersection not allowed"},
                "shapeOptions": {"color": "#9700ff"},
            },
        },
        edit_options={"edit": True, "remove": True},
    )
    draw.add_to(folium_map)

    # Build kwargs for st_folium – include a stable key that changes when we want a full reset
    map_key = f"geo_map_{st.session_state['geo_map_key']}"
    st_folium_kwargs = {
        "fig": folium_map,
        "returned_objects": ["all_drawings"],
        "key": map_key,
    }
    if width is not None:
        st_folium_kwargs["width"] = width
    if height is not None:
        st_folium_kwargs["height"] = height
    returned = st_folium(**st_folium_kwargs)

    # Process any drawing updates.
    _draw_polygon_callback(returned)

    # UI – show current polygon info and control buttons.
    col1, col2 = st.columns([3, 1])
    with col1:
        if st.session_state["search_area"]:
            st.subheader("🔷 Selected Search Area")
            st.json(st.session_state["search_area"]["geometry"])  # pretty‑print GeoJSON
            try:
                coords = st.session_state["search_area"]["geometry"]["coordinates"][0]
                vertex_count = len(coords) - 1  # last point repeats first
                area_km2 = _approx_area_km2(coords)
                st.caption(f"Vertices: {vertex_count}")
                st.caption(f"Approx. area: {area_km2:.3f} km² (rough estimate)")
            except Exception:
                st.caption("Area/vertex info unavailable.")
        else:
            st.info("Draw a polygon on the map to define a search area.")
    with col2:
        if st.button("Clear Polygon"):
            st.session_state["search_area"] = None
            st.session_state["geo_map_key"] += 1  # force map reset
            st.rerun()
        if st.button("Clear All Markers"):
            clear_markers()
            st.session_state["geo_map_key"] += 1  # reset map to remove markers
            st.rerun()

# End of map_component.py