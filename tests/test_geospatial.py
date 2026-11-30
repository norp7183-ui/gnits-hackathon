import pytest
import math
from src.geo.utils import (
    haversine,
    perimeter_km,
    area_km2,
    centroid,
    bounding_box,
    vertex_count,
    validate_geojson_polygon,
)

# Helper to create simple square polygon (lon, lat) list closed (first==last)

def make_square(lon, lat, size_deg):
    return [
        [lon, lat],
        [lon + size_deg, lat],
        [lon + size_deg, lat + size_deg],
        [lon, lat + size_deg],
        [lon, lat],  # closing point
    ]

def test_haversine_basic():
    # distance between same point should be zero
    assert haversine(0, 0, 0, 0) == pytest.approx(0.0)
    # known distance: approx 111.19 km per degree latitude near equator
    assert haversine(0, 0, 0, 1) == pytest.approx(111.19, rel=0.01)

def test_perimeter_square_equator():
    # 1° side square near equator (lat~0)
    coords = make_square(0, 0, 1)
    perim = perimeter_km(coords)
    # each side ~111.19 km, perimeter ~4*111.19
    assert perim == pytest.approx(4 * 111.19, rel=0.02)

def test_area_square_equator():
    coords = make_square(0, 0, 1)
    area = area_km2(coords)
    # planar approx: (111.32 km per deg lat) * (111.32 km per deg lon at equator)
    # 1°x1° ~ 12364 km² (111.32^2)
    expected = (111_320 * 111_320) / 1_000_000  # convert m² to km²
    assert area == pytest.approx(expected, rel=0.05)

def test_area_square_lat17():
    # 1° side square at latitude 17°
    coords = make_square(0, 17, 1)
    area = area_km2(coords)
    m_per_deg_lat = 111_320
    m_per_deg_lon = 111_320 * math.cos(math.radians(17))
    expected = (m_per_deg_lat * m_per_deg_lon) / 1_000_000
    assert area == pytest.approx(expected, rel=0.05)

def test_centroid_and_bbox():
    coords = make_square(-10, 5, 2)
    cent = centroid(coords)
    assert cent[0] == pytest.approx(-9.0)
    assert cent[1] == pytest.approx(6.0)
    bbox = bounding_box(coords)
    assert bbox == (-10, 5, -8, 7)

def test_vertex_count():
    coords = make_square(0, 0, 1)
    assert vertex_count(coords) == 4
    # without explicit closing point
    coords_no_close = coords[:-1]
    assert vertex_count(coords_no_close) == 4

def test_validate_geojson_polygon_valid():
    poly = {
        "type": "Polygon",
        "coordinates": [make_square(0, 0, 1)],
    }
    assert validate_geojson_polygon(poly) is True

def test_validate_geojson_polygon_invalid_type():
    poly = {"type": "LineString", "coordinates": []}
    assert not validate_geojson_polygon(poly)

def test_validate_geojson_polygon_self_intersecting():
    # Bow‑tie shape
    poly = {
        "type": "Polygon",
        "coordinates": [[
            [0, 0], [1, 1], [0, 1], [1, 0], [0, 0]
        ]],
    }
    assert not validate_geojson_polygon(poly)

def test_validate_geojson_polygon_missing_closure():
    poly = {
        "type": "Polygon",
        "coordinates": [[
            [0, 0], [1, 0], [1, 1], [0, 1]
        ]],
    }
    # missing closing point – should be rejected
    assert not validate_geojson_polygon(poly)

from src.geo.utils import (
    haversine,
    perimeter_km,
    area_km2,
    centroid,
    bounding_box,
    vertex_count,
    validate_geojson_polygon,
)

# Helper to create simple square polygon (lon, lat) list closed (first==last)

def make_square(lon, lat, size_deg):
    return [
        [lon, lat],
        [lon + size_deg, lat],
        [lon + size_deg, lat + size_deg],
        [lon, lat + size_deg],
        [lon, lat],  # closing point
    ]

def test_haversine_basic():
    # distance between same point should be zero
    assert haversine(0, 0, 0, 0) == pytest.approx(0.0)
    # known distance: approx 111.19 km per degree latitude near equator
    assert haversine(0, 0, 0, 1) == pytest.approx(111.19, rel=0.01)

def test_perimeter_square_equator():
    # 1° side square near equator (lat~0)
    coords = make_square(0, 0, 1)
    perim = perimeter_km(coords)
    # each side ~111.19 km, perimeter ~4*111.19
    assert perim == pytest.approx(4 * 111.19, rel=0.02)

def test_area_square_equator():
    coords = make_square(0, 0, 1)
    area = area_km2(coords)
    # planar approx: (111.32 km per deg lat) * (111.32 km per deg lon at equator)
    # 1°x1° ~ 12364 km² (111.32^2)
    expected = 111_320 * 111_320 / 1_000_000  # convert m² to km²
    assert area == pytest.approx(expected, rel=0.05)

def test_area_square_lat17():
    # 1° side square at latitude 17°
    coords = make_square(0, 17, 1)
    area = area_km2(coords)
    # Expected area reduces due to longitude shrink: m_per_deg_lon = cos(lat)*111320
    m_per_deg_lat = 111_320
    m_per_deg_lon = 111_320 * pytest.approx(math.cos(math.radians(17)), rel=0.0001)
    expected = (m_per_deg_lat * m_per_deg_lon) / 1_000_000
    assert area == pytest.approx(expected, rel=0.05)

def test_centroid_and_bbox():
    coords = make_square(-10, 5, 2)
    cent = centroid(coords)
    assert cent == pytest.approx((-9.0, 6.0))
    bbox = bounding_box(coords)
    assert bbox == (-10, 5, -8, 7)

def test_vertex_count():
    coords = make_square(0, 0, 1)
    assert vertex_count(coords) == 4
    # without explicit closing point
    coords_no_close = coords[:-1]
    assert vertex_count(coords_no_close) == 4

def test_validate_geojson_polygon_valid():
    poly = {
        "type": "Polygon",
        "coordinates": [make_square(0, 0, 1)],
    }
    assert validate_geojson_polygon(poly) is True

def test_validate_geojson_polygon_invalid_type():
    poly = {"type": "LineString", "coordinates": []}
    assert not validate_geojson_polygon(poly)

def test_validate_geojson_polygon_self_intersecting():
    # Bow‑tie shape
    poly = {
        "type": "Polygon",
        "coordinates": [[
            [0, 0], [1, 1], [0, 1], [1, 0], [0, 0]
        ]],
    }
    assert not validate_geojson_polygon(poly)

def test_validate_geojson_polygon_missing_closure():
    poly = {
        "type": "Polygon",
        "coordinates": [[
            [0, 0], [1, 0], [1, 1], [0, 1]
        ]],
    }
    # missing closing point – should be rejected
    assert not validate_geojson_polygon(poly)
