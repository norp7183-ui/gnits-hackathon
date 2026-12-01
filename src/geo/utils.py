"""Geographic utility functions for AURORA.

This module provides reusable, pure‑Python calculations for polygon
validation and geodesic metrics without requiring external GIS
libraries.  All functions operate on GeoJSON‑style coordinate lists
(`[[lon, lat], ...]`).  The implementation uses the Haversine formula
for distances, a spherical‑Earth approximation for area (sufficient
for the scales used in this project), and simple arithmetic for
centroid and bounding‑box.
"""

import math
from typing import List, Tuple, Dict, Any, Optional

EARTH_RADIUS_KM = 6371.0088  # mean radius (WGS‑84)


def haversine(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    """Return the great‑circle distance between two points.

    Parameters
    ----------
    lon1, lat1, lon2, lat2: float
        Longitude and latitude in decimal degrees.
    Returns
    -------
    float
        Distance in kilometres.
    """
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))


def perimeter_km(coords: List[List[float]]) -> float:
    """Perimeter of a polygon (lon/lat list) in kilometres.

    The first point may be repeated as the last one; if not, the function
    closes the loop automatically.
    """
    if not coords:
        return 0.0
    # Ensure closed loop
    if coords[0] != coords[-1]:
        pts = coords + [coords[0]]
    else:
        pts = coords
    perim = 0.0
    for i in range(len(pts) - 1):
        lon1, lat1 = pts[i]
        lon2, lat2 = pts[i + 1]
        perim += haversine(lon1, lat1, lon2, lat2)
    return perim


def _planar_area_m2(coords: List[List[float]]) -> float:
    """Helper: planar area in square metres using equirectangular projection.

    This is a cheap approximation based on average latitude for the
    conversion factor.  It is used internally by :func:`area_km2`.
    """
    if not coords:
        return 0.0
    # Ensure closed polygon
    if coords[0] != coords[-1]:
        pts = coords + [coords[0]]
    else:
        pts = coords
    if len(pts) < 4:
        return 0.0
    avg_lat = sum(p[1] for p in pts) / len(pts)
    m_per_deg_lat = 111_320.0
    m_per_deg_lon = 40_075_000.0 * math.cos(math.radians(avg_lat)) / 360.0
    xs = [p[0] * m_per_deg_lon for p in pts]
    ys = [p[1] * m_per_deg_lat for p in pts]
    area = 0.0
    for i in range(len(xs) - 1):
        area += xs[i] * ys[i + 1] - xs[i + 1] * ys[i]
    return abs(area) / 2.0


def area_km2(coords: List[List[float]]) -> float:
    """Approximate geodesic area of a polygon in square kilometres.

    The implementation uses a planar equirectangular approximation
    (the same approach that existed in the original code) but is
    encapsulated here for reuse.
    """
    return _planar_area_m2(coords) / 1_000_000.0


def centroid(coords: List[List[float]]) -> Tuple[float, float]:
    """Arithmetic centroid (lon, lat) of the polygon vertices.

    The first/last point may be duplicated for closure; it is ignored to avoid
    skewing the average.
    """
    if not coords:
        return (0.0, 0.0)
    # Remove duplicate closing point if present
    pts = coords[:-1] if len(coords) > 1 and coords[0] == coords[-1] else coords
    lons = [p[0] for p in pts]
    lats = [p[1] for p in pts]
    return (sum(lons) / len(lons), sum(lats) / len(lats))


def bounding_box(coords: List[List[float]]) -> Tuple[float, float, float, float]:
    """Return (min_lon, min_lat, max_lon, max_lat)."""
    if not coords:
        return (0.0, 0.0, 0.0, 0.0)
    lons = [p[0] for p in coords]
    lats = [p[1] for p in coords]
    return (min(lons), min(lats), max(lons), max(lats))


def vertex_count(coords: List[List[float]]) -> int:
    """Return number of distinct vertices (excluding duplicate closing point)."""
    if not coords:
        return 0
    return len(coords) - (1 if len(coords) > 1 and coords[0] == coords[-1] else 0)


def _segments_intersect(a1: Tuple[float, float], a2: Tuple[float, float],
                         b1: Tuple[float, float], b2: Tuple[float, float]) -> bool:
    """Return True if line segments a1‑a2 and b1‑b2 intersect (excluding shared endpoints)."""
    def orient(p, q, r):
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])

    o1 = orient(a1, a2, b1)
    o2 = orient(a1, a2, b2)
    o3 = orient(b1, b2, a1)
    o4 = orient(b1, b2, a2)
    if o1 == 0 and o2 == 0 and o3 == 0 and o4 == 0:
        # Colinear – treat as no intersection for our simple validator
        return False
    return (o1 * o2 < 0) and (o3 * o4 < 0)


def is_self_intersecting(coords: List[List[float]]) -> bool:
    """Detect simple self‑intersection (bow‑tie) in a polygon.

    The algorithm checks each pair of non‑adjacent edges for intersection.
    It is O(n²) but polygons used in the UI are small (<20 vertices).
    """
    if len(coords) < 4:
        return False
    # Ensure closed loop for edge iteration
    pts = coords if coords[0] == coords[-1] else coords + [coords[0]]
    n = len(pts) - 1  # number of edges
    for i in range(n):
        a1, a2 = pts[i], pts[i + 1]
        for j in range(i + 2, n):
            # Skip adjacent edges and the first/last pair which share a vertex
            if i == 0 and j == n - 1:
                continue
            b1, b2 = pts[j], pts[j + 1]
            if _segments_intersect((a1[0], a1[1]), (a2[0], a2[1]), (b1[0], b1[1]), (b2[0], b2[1])):
                return True
    return False


def validate_geojson_polygon(geom: Dict[str, Any]) -> bool:
    """Validate a GeoJSON Polygon geometry or a GeoJSON Feature containing a Polygon.

    Checks performed:
    * Unwraps Feature geometry if a GeoJSON Feature is passed
    * ``type`` equals ``"Polygon"``
    * ``coordinates`` is a list containing at least one linear ring
    * the outer ring has at least four points (including closure)
    * coordinates are finite numeric ``[lon, lat]`` pairs within valid WGS-84 bounds
    * first and last points are (near) equal
    * the polygon is not self‑intersecting and has positive area
    """
    if not isinstance(geom, dict):
        return False
    # If passed a GeoJSON Feature, inspect its geometry
    if geom.get("type") == "Feature":
        geom = geom.get("geometry")
        if not isinstance(geom, dict):
            return False
    if geom.get("type") != "Polygon":
        return False
    coords = geom.get("coordinates")
    if not isinstance(coords, list) or not coords:
        return False
    outer = coords[0]
    if not isinstance(outer, list) or len(outer) < 4:
        return False
    # numeric check, bounds check, and closure
    for pt in outer:
        if not (isinstance(pt, (list, tuple)) and len(pt) == 2):
            return False
        if not all(
            isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
            for v in pt
        ):
            return False
        lon, lat = pt[0], pt[1]
        if not (-180.0 <= lon <= 180.0 and -90.0 <= lat <= 90.0):
            return False
    first, last = outer[0], outer[-1]
    if abs(first[0] - last[0]) > 1e-9 or abs(first[1] - last[1]) > 1e-9:
        return False
    if is_self_intersecting(outer):
        return False
    if area_km2(outer) <= 0.0:
        return False
    return True


def extract_polygon_geometry(geojson: Any) -> Optional[Dict[str, Any]]:
    """Extract the Polygon geometry dict from a valid GeoJSON Feature or Polygon."""
    if not validate_geojson_polygon(geojson):
        return None
    if geojson.get("type") == "Feature":
        return geojson["geometry"]
    return geojson


def extract_polygon_coordinates(geojson: Any) -> List[List[float]]:
    """Return the outer ring ``[[lon, lat], ...]`` from a valid GeoJSON Polygon/Feature."""
    geom = extract_polygon_geometry(geojson)
    if geom is None:
        return []
    return geom["coordinates"][0]


def normalize_polygon_feature(geojson: Any) -> Optional[Dict[str, Any]]:
    """Normalize a validated Polygon or Feature GeoJSON into a standard GeoJSON Feature."""
    if not validate_geojson_polygon(geojson):
        return None
    properties: Dict[str, Any] = {}
    if geojson.get("type") == "Feature":
        raw_props = geojson.get("properties")
        if isinstance(raw_props, dict):
            properties = dict(raw_props)
        raw_geom = geojson["geometry"]
    else:
        raw_geom = geojson

    normalized_rings = [
        [[float(pt[0]), float(pt[1])] for pt in ring]
        for ring in raw_geom["coordinates"]
        if isinstance(ring, list)
    ]
    return {
        "type": "Feature",
        "properties": properties,
        "geometry": {
            "type": "Polygon",
            "coordinates": normalized_rings,
        },
    }


def summarize_polygon(geojson: Any) -> Optional[Dict[str, Any]]:
    """Return structured geometry metadata and geospatial metrics for a polygon.

    Returns ``None`` if ``geojson`` is missing or invalid.
    """
    feature = normalize_polygon_feature(geojson)
    if feature is None:
        return None
    geometry = feature["geometry"]
    coords = geometry["coordinates"][0]
    return {
        "geometry_type": geometry["type"],
        "vertex_count": vertex_count(coords),
        "area_km2": area_km2(coords),
        "perimeter_km": perimeter_km(coords),
        "centroid": centroid(coords),
        "bounding_box": bounding_box(coords),
        "geometry": geometry,
        "feature": feature,
    }


__all__ = [
    "haversine",
    "perimeter_km",
    "area_km2",
    "centroid",
    "bounding_box",
    "vertex_count",
    "validate_geojson_polygon",
    "extract_polygon_geometry",
    "extract_polygon_coordinates",
    "normalize_polygon_feature",
    "summarize_polygon",
]
