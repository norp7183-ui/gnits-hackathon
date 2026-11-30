"""Reusable Folium map component for the AURORA frontend.

Provides:
- ``draw_interactive_map`` – renders a Folium map with Leaflet‑draw enabled,
  updates ``st.session_state['search_area']`` with drawn polygon GeoJSON.
- Marker management helpers (``add_marker``, ``remove_marker``, ``clear_markers``).

All geographic calculations are delegated to ``src.geo.utils`` to keep the UI
layer thin and reusable.
"""

from typing import Any, Dict, List, Optional
import streamlit as st
import folium
from folium import plugins
from streamlit_folium import st_folium

# ---------------------------------------------------------------------------
# Session‑state helpers
# ---------------------------------------------------------------------------

def _init_state() -> None:
    """Ensure required keys exist in ``st.session_state``."""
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
    """Add or update a marker in session state."""
    _init_state()
    st.session_state["map_markers"][marker_id] = {"lat": lat, "lon": lon, "label": label, "icon": icon}

def remove_marker(marker_id: str) -> None:
    """Remove a marker from the session state if it exists."""
    _init_state()
    st.session_state["map_markers"].pop(marker_id, None)

def clear_markers() -> None:
    """Remove all markers from the session state."""
    _init_state()
    st.session_state["map_markers"].clear()

# ---------------------------------------------------------------------------
# Geometry utilities – thin wrappers around src.geo.utils
# ---------------------------------------------------------------------------
from src.geo.utils import (
    area_km2,
    perimeter_km,
    centroid,
    bounding_box,
    vertex_count,
    validate_geojson_polygon,
)

def _validate_polygon(geom: Dict[str, Any]) -> bool:
    """Legacy wrapper kept for backward compatibility with existing code."""
    return validate_geojson_polygon(geom)

# ---------------------------------------------------------------------------
# Callback handling for drawing updates
# ---------------------------------------------------------------------------

def _draw_polygon_callback(returned_objects: Any) -> None:
    """Safely process polygon drawing data returned by st_folium."""
    _init_state()

    drawings: List[Dict[str, Any]] = []

    if isinstance(returned_objects, dict):
        candidate_drawings = returned_objects.get("all_drawings")
        if isinstance(candidate_drawings, list):
            drawings = candidate_drawings

    polygon_geojson: Optional[Dict[str, Any]] = None

    for drawing in drawings:
        if not isinstance(drawing, dict):
            continue

        geometry = drawing.get("geometry")

        if not isinstance(geometry, dict):
            continue

        if geometry.get("type") == "Polygon":
            polygon_geojson = drawing
            break

    if polygon_geojson is not None:
        if _validate_polygon(polygon_geojson):
            st.session_state["search_area"] = polygon_geojson
        else:
            st.warning("Drawn geometry is invalid and was ignored.")

# ---------------------------------------------------------------------------
# Map rendering with drawing support
# ---------------------------------------------------------------------------

def draw_interactive_map(
    center: List[float] | None = None,
    zoom: int = 14,
    width: Optional[int] = None,
    height: Optional[int] = None,
) -> None:
    """Render an interactive Folium map with drawing and markers.

    The UI displays polygon information (vertex count, approximate area) and
    provides buttons to clear the polygon or all markers.
    """
    _init_state()
    if center is None:
        center = [
            st.session_state.get("DEFAULT_LAT", 17.4126),
            st.session_state.get("DEFAULT_LON", 78.3977),
        ]
    folium_map = folium.Map(location=center, zoom_start=zoom, tiles="OpenStreetMap")

    # Add existing markers from session state
    for mid, meta in st.session_state["map_markers"].items():
        folium.Marker(
            [meta["lat"], meta["lon"]],
            popup=meta.get("label", ""),
            tooltip=mid,
            icon=folium.Icon(color="red", icon=meta.get("icon", "info-sign")),
        ).add_to(folium_map)

    # FeatureGroup to hold editable shapes (including existing stored polygon)
    draw_feature_group = folium.FeatureGroup(name="search_area_layer")

    if st.session_state["search_area"]:
        # Render existing search area into feature group so Leaflet.Draw can select/edit it
        folium.GeoJson(
            st.session_state["search_area"],
            name="search_area_polygon",
            style_function=lambda x: {
                "color": "#9700ff",
                "fillColor": "#9700ff",
                "fillOpacity": 0.2,
                "weight": 3,
            },
        ).add_to(draw_feature_group)

    draw_feature_group.add_to(folium_map)

    # Enable Leaflet‑draw (polygon only) linked to the editable feature group
    draw = plugins.Draw(
        export=False,
        feature_group=draw_feature_group,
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
                verts = vertex_count(coords)
                area = area_km2(coords)
                perim = perimeter_km(coords)
                cent = centroid(coords)
                bbox = bounding_box(coords)
                st.caption(f"Vertices: {verts}")
                st.caption(f"Approx. area: {area:.3f} km² (rough estimate)")
                st.caption(f"Perimeter: {perim:.3f} km")
                st.caption(f"Centroid (lon, lat): ({cent[0]:.6f}, {cent[1]:.6f})")
                st.caption(f"BBox: {bbox}")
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
