"""Reusable Folium map component for the AURORA frontend.

Provides:
- ``draw_interactive_map`` – renders a Folium map with Leaflet‑draw enabled,
  updates ``st.session_state['search_area']`` with drawn polygon GeoJSON.
- Marker management helpers (``add_marker``, ``remove_marker``, ``clear_markers``).

All geographic calculations are delegated to ``src.geo.utils`` to keep the UI
layer thin and reusable.
"""

import copy
import json
from typing import Any, Dict, List, Optional
import streamlit as st
import folium
from folium import plugins
from streamlit_folium import st_folium


def draw_coverage_map(regions: list[dict], key: str) -> None:
    """Render fixed synthetic geometry in a Leaflet diagram without basemap tiles."""
    coverage_map = folium.Map(tiles=None, crs="Simple", zoom_start=6, min_zoom=4, max_zoom=8,
                              attribution_control=False)
    bounds = []
    for region in regions:
        points = [(y, x) for x, y in region["vertices"]]
        bounds.extend(points)
        association = region["association"]
        label = region["region_id"]
        status = "Visited" if region["visited"] else "Remaining"
        association_status = f"{association['source'].title()} association" if association else "Unassigned"
        folium.Polygon(
            points, color="#1d4ed8" if association else "#475569", weight=3,
            dash_array=None if association else "5 4",
            fill=True, fill_color="#22c55e" if region["visited"] else "#e2e8f0", fill_opacity=0.65,
            tooltip=f"{label} · {status} · {association_status}",
        ).add_to(coverage_map)
        center = tuple(sum(point[axis] for point in points) / len(points) for axis in range(2))
        folium.Marker(center, icon=folium.DivIcon(
            icon_size=(66, 20), icon_anchor=(33, 10),
            html=f'<div style="color:#0f172a;font-weight:bold;text-align:center;white-space:nowrap">{label}</div>',
        )).add_to(coverage_map)
    coverage_map.fit_bounds(bounds, padding=(25, 25))
    st_folium(coverage_map, key=key, use_container_width=True, height=380, returned_objects=[])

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
    if "geo_map_seed_area" not in st.session_state:
        st.session_state["geo_map_seed_area"] = copy.deepcopy(st.session_state["search_area"])
    if "geo_map_needs_sync" not in st.session_state:
        st.session_state["geo_map_needs_sync"] = False
    if "geo_map_seen_drawings_key" not in st.session_state:
        st.session_state["geo_map_seen_drawings_key"] = None


def _clear_polygon_callback() -> None:
    """Clear active search polygon and force a clean map component remount."""
    _init_state()
    st.session_state["search_area"] = None
    st.session_state["geo_map_seed_area"] = None
    st.session_state["geo_map_needs_sync"] = False
    st.session_state["geo_map_seen_drawings_key"] = None
    st.session_state["geo_map_key"] += 1


def _clear_markers_callback() -> None:
    """Clear all markers while preserving any active search polygon on remount."""
    clear_markers()
    st.session_state["geo_map_seed_area"] = copy.deepcopy(st.session_state["search_area"])
    st.session_state["geo_map_needs_sync"] = False
    st.session_state["geo_map_seen_drawings_key"] = None
    st.session_state["geo_map_key"] += 1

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
    extract_polygon_coordinates,
    normalize_polygon_feature,
    summarize_polygon,
)

def _validate_polygon(geom: Dict[str, Any]) -> bool:
    """Legacy wrapper kept for backward compatibility with existing code."""
    return validate_geojson_polygon(geom)

# ---------------------------------------------------------------------------
# Callback handling for drawing updates
# ---------------------------------------------------------------------------

def _draw_polygon_callback(returned_objects: Any, map_key: Optional[str] = None) -> bool:
    """Safely process polygon drawing data returned by ``st_folium``.

    Returns ``True`` when the frontend map canvas must remount to stay
    synchronized with single-active-polygon state (for example, replacing an
    older polygon when a second polygon is drawn, or after deleting a seeded
    polygon via Leaflet.Draw's delete control).
    """
    _init_state()

    if not isinstance(returned_objects, dict) or "all_drawings" not in returned_objects:
        return False

    candidate_drawings = returned_objects.get("all_drawings")
    if not isinstance(candidate_drawings, list):
        return False

    polygon_drawings: List[Dict[str, Any]] = []
    for drawing in candidate_drawings:
        if not isinstance(drawing, dict):
            continue
        if drawing.get("type") == "Polygon":
            polygon_drawings.append(drawing)
            continue
        geometry = drawing.get("geometry")
        if isinstance(geometry, dict) and geometry.get("type") == "Polygon":
            polygon_drawings.append(drawing)

    # An explicit empty list on an active map instance means Leaflet.Draw deleted the polygon.
    if len(candidate_drawings) == 0:
        if map_key is not None and st.session_state.get("geo_map_seen_drawings_key") == map_key:
            had_seed = st.session_state.get("geo_map_seed_area") is not None
            st.session_state["search_area"] = None
            st.session_state["geo_map_seed_area"] = None
            st.session_state["geo_map_seen_drawings_key"] = None
            if had_seed:
                st.session_state["geo_map_key"] += 1
                return True
        return False

    if not polygon_drawings:
        return False

    polygon_geojson = polygon_drawings[-1]
    normalized = normalize_polygon_feature(polygon_geojson)
    if normalized is None:
        st.warning("Drawn geometry is invalid and was ignored.")
        return False

    st.session_state["search_area"] = normalized
    if map_key is not None:
        st.session_state["geo_map_seen_drawings_key"] = map_key

    # Single-active-area mode: if user drew an additional polygon over an existing one,
    # remount the map seeded with only the new active polygon.
    if len(polygon_drawings) > 1:
        st.session_state["geo_map_seed_area"] = copy.deepcopy(normalized)
        st.session_state["geo_map_key"] += 1
        st.session_state["geo_map_seen_drawings_key"] = f"geo_map_{st.session_state['geo_map_key']}"
        return True

    return False

def _render_selected_search_area(search_area: Optional[Dict[str, Any]]) -> None:
    """Render structured metrics and collapsible GeoJSON for the active search area."""
    if not search_area:
        st.info("Draw a polygon on the map to define a search area.")
        return

    summary = summarize_polygon(search_area)
    if summary is None:
        st.warning("Selected search area geometry is invalid or unavailable.")
        return

    st.subheader("🔷 Selected Search Area")

    m1, m2, m3, m4 = st.columns(4)
    m1.metric("Geometry Type", summary["geometry_type"])
    m2.metric("Vertices", str(summary["vertex_count"]))
    m3.metric("Approx. Area", f"{summary['area_km2']:.3f} km²")
    m4.metric("Perimeter", f"{summary['perimeter_km']:.3f} km")

    cent_lon, cent_lat = summary["centroid"]
    min_lon, min_lat, max_lon, max_lat = summary["bounding_box"]
    d1, d2 = st.columns(2)
    with d1:
        st.markdown(f"**Centroid (lon, lat):** `{cent_lon:.6f}, {cent_lat:.6f}`")
    with d2:
        st.markdown(
            f"**Bounding Box (min_lon, min_lat, max_lon, max_lat):** "
            f"`[{min_lon:.6f}, {min_lat:.6f}, {max_lon:.6f}, {max_lat:.6f}]`"
        )

    with st.expander("View Polygon Coordinates (GeoJSON)", expanded=False):
        geojson_text = json.dumps(summary["feature"], indent=2)
        st.code(geojson_text, language="json")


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
    if st.session_state.get("geo_map_needs_sync"):
        st.session_state["geo_map_seed_area"] = copy.deepcopy(st.session_state["search_area"])
        st.session_state["geo_map_needs_sync"] = False
        st.session_state["geo_map_seen_drawings_key"] = None
        st.session_state["geo_map_key"] += 1

    map_key = f"geo_map_{st.session_state['geo_map_key']}"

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

    # FeatureGroup to hold editable shapes (seeded only when mounting/syncing a map instance)
    draw_feature_group = folium.FeatureGroup(name="search_area_layer")

    seed_area = st.session_state.get("geo_map_seed_area")
    if seed_area:
        # Render existing search area as an editable Leaflet Polygon directly inside draw_feature_group
        coords = extract_polygon_coordinates(seed_area)
        if coords:
            ring = coords[:-1] if len(coords) > 1 and coords[0] == coords[-1] else coords
            folium.Polygon(
                locations=[[pt[1], pt[0]] for pt in ring],
                color="#9700ff",
                fill=True,
                fill_color="#9700ff",
                fill_opacity=0.2,
                weight=3,
            ).add_to(draw_feature_group)
            st.session_state["geo_map_seen_drawings_key"] = map_key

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

    # Build kwargs for st_folium – include a stable key that changes only on explicit reset/sync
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
    if _draw_polygon_callback(returned, map_key=map_key):
        st.rerun()

    # UI – show current polygon info and control buttons.
    col1, col2 = st.columns([3, 1])
    with col1:
        _render_selected_search_area(st.session_state["search_area"])
    with col2:
        clear_poly_clicked = st.button("Clear Polygon", on_click=_clear_polygon_callback)
        if clear_poly_clicked and st.session_state["search_area"] is not None:
            _clear_polygon_callback()
            st.rerun()
        clear_markers_clicked = st.button("Clear All Markers", on_click=_clear_markers_callback)
        if clear_markers_clicked and st.session_state["map_markers"]:
            _clear_markers_callback()
            st.rerun()

# End of map_component.py
