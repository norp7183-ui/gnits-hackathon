"""Small-polygon check using the current public geospatial helpers."""

import pytest

from src.geo.utils import area_km2, bounding_box, centroid, perimeter_km, validate_geojson_polygon


def test_small_square_at_equator():
    side = 0.01
    square = [[0, 0], [side, 0], [side, side], [0, side], [0, 0]]
    assert validate_geojson_polygon({"type": "Polygon", "coordinates": [square]})
    assert area_km2(square) == pytest.approx(1.2392, rel=0.002)
    assert perimeter_km(square) == pytest.approx(4.4478, rel=0.002)
    assert centroid(square) == pytest.approx((0.005, 0.005))
    assert bounding_box(square) == (0, 0, side, side)
