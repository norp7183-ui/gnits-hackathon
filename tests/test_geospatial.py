import json
import math
from unittest.mock import MagicMock, patch
import pytest

from src.geo.utils import (
    haversine,
    perimeter_km,
    area_km2,
    centroid,
    bounding_box,
    vertex_count,
    validate_geojson_polygon,
    extract_polygon_coordinates,
    normalize_polygon_feature,
    summarize_polygon,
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
    # 1°x1° ~ 12392 km²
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

def test_validate_geojson_feature_polygon_valid():
    feature = {
        "type": "Feature",
        "properties": {},
        "geometry": {
            "type": "Polygon",
            "coordinates": [make_square(78.39, 17.41, 0.05)],
        },
    }
    assert validate_geojson_polygon(feature) is True

def test_validate_geojson_feature_polygon_invalid_geometry():
    feature_invalid = {
        "type": "Feature",
        "properties": {},
        "geometry": {
            "type": "LineString",
            "coordinates": [[0, 0], [1, 1]],
        },
    }
    assert not validate_geojson_polygon(feature_invalid)

def test_validate_geojson_feature_polygon_self_intersecting():
    feature_bowtie = {
        "type": "Feature",
        "properties": {},
        "geometry": {
            "type": "Polygon",
            "coordinates": [[
                [0, 0], [1, 1], [0, 1], [1, 0], [0, 0]
            ]],
        },
    }
    assert not validate_geojson_polygon(feature_bowtie)

def test_validate_geojson_feature_not_dict_geometry():
    feature_bad = {
        "type": "Feature",
        "properties": {},
        "geometry": "not-a-dict",
    }
    assert not validate_geojson_polygon(feature_bad)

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

def test_polygon_editing_geometry_update():
    """Verify that editing vertices updates area, perimeter, and centroid correctly."""
    # Original 1x1 degree square at (0, 0)
    orig_coords = make_square(0, 0, 1)
    orig_area = area_km2(orig_coords)
    orig_perim = perimeter_km(orig_coords)
    orig_cent = centroid(orig_coords)

    # Operator edits the boundary: expands north by 1 degree (1x2 degrees)
    edited_coords = [
        [0, 0],
        [1, 0],
        [1, 2],
        [0, 2],
        [0, 0]
    ]
    edited_poly = {"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [edited_coords]}}
    assert validate_geojson_polygon(edited_poly) is True

    edited_area = area_km2(edited_coords)
    edited_perim = perimeter_km(edited_coords)
    edited_cent = centroid(edited_coords)

    # Area should approximately double
    assert edited_area == pytest.approx(2 * orig_area, rel=0.01)
    # Perimeter should increase from 4 sides to 6 sides (1 + 2 + 1 + 2)
    assert edited_perim > orig_perim
    # Centroid latitude should move from 0.5 to 1.0
    assert orig_cent[1] == pytest.approx(0.5)
    assert edited_cent[1] == pytest.approx(1.0)


def test_validate_rejects_invalid_values_and_degenerate_polygons():
    # Out-of-bounds latitude
    assert not validate_geojson_polygon({
        "type": "Polygon",
        "coordinates": [[[0, 0], [1, 0], [1, 95], [0, 95], [0, 0]]],
    })
    # Boolean values must not be accepted as numbers
    assert not validate_geojson_polygon({
        "type": "Polygon",
        "coordinates": [[[True, False], [1, 0], [1, 1], [0, 1], [True, False]]],
    })
    # NaN coordinate
    assert not validate_geojson_polygon({
        "type": "Polygon",
        "coordinates": [[[0, 0], [float("nan"), 0], [1, 1], [0, 1], [0, 0]]],
    })
    # Zero-area collapsed polygon
    assert not validate_geojson_polygon({
        "type": "Polygon",
        "coordinates": [[[0, 0], [0, 0], [0, 0], [0, 0]]],
    })


def test_normalize_and_summarize_polygon_display_data():
    raw_geom = {
        "type": "Polygon",
        "coordinates": [make_square(78.39, 17.41, 0.05)],
    }
    normalized = normalize_polygon_feature(raw_geom)
    assert normalized is not None
    assert normalized["type"] == "Feature"
    assert normalized["geometry"]["type"] == "Polygon"

    summary = summarize_polygon(normalized)
    assert summary is not None
    assert summary["geometry_type"] == "Polygon"
    assert summary["vertex_count"] == 4
    assert summary["area_km2"] > 0
    assert summary["perimeter_km"] > 0
    assert summary["centroid"][0] == pytest.approx(78.415)
    assert summary["centroid"][1] == pytest.approx(17.435)
    assert summary["bounding_box"] == pytest.approx((78.39, 17.41, 78.44, 17.46))

    # Formatted GeoJSON output must be valid, parseable JSON without SVG/HTML fragments
    formatted = json.dumps(summary["feature"], indent=2)
    assert "<svg" not in formatted.lower()
    parsed = json.loads(formatted)
    assert parsed["geometry"]["coordinates"][0] == make_square(78.39, 17.41, 0.05)

    assert summarize_polygon(None) is None
    assert summarize_polygon({"type": "LineString", "coordinates": []}) is None


def test_draw_polygon_callback_edge_cases_and_replacement():
    import frontend.map_component as mc

    fake_state = {}
    with patch.object(mc, "st") as mock_st:
        mock_st.session_state = fake_state

        # Empty/invalid callback shapes must not crash or populate search_area
        for payload in [None, "invalid", {}, {"all_drawings": None}, {"all_drawings": "bad"}, {"all_drawings": []}, {"all_drawings": [None, {"geometry": "bad"}]}]:
            mc._draw_polygon_callback(payload)
            assert fake_state["search_area"] is None

        # Valid drawn polygon updates search_area
        poly_1 = {
            "type": "Feature",
            "properties": {},
            "geometry": {"type": "Polygon", "coordinates": [make_square(78.39, 17.41, 0.05)]},
        }
        mc._draw_polygon_callback({"all_drawings": [poly_1]})
        assert fake_state["search_area"]["geometry"]["coordinates"][0] == make_square(78.39, 17.41, 0.05)

        # Empty callback preserves existing valid polygon
        mc._draw_polygon_callback(None)
        mc._draw_polygon_callback({"all_drawings": []})
        assert fake_state["search_area"]["geometry"]["coordinates"][0] == make_square(78.39, 17.41, 0.05)

        # Invalid drawn polygon warns and preserves existing valid polygon
        invalid_bowtie = {
            "type": "Feature",
            "properties": {},
            "geometry": {"type": "Polygon", "coordinates": [[[0, 0], [1, 1], [0, 1], [1, 0], [0, 0]]]},
        }
        mc._draw_polygon_callback({"all_drawings": [invalid_bowtie]})
        mock_st.warning.assert_called()
        assert fake_state["search_area"]["geometry"]["coordinates"][0] == make_square(78.39, 17.41, 0.05)

        # Redrawn / edited polygon replaces previous polygon
        poly_2 = {
            "type": "Feature",
            "properties": {},
            "geometry": {"type": "Polygon", "coordinates": [make_square(78.39, 17.41, 0.10)]},
        }
        mc._draw_polygon_callback({"all_drawings": [poly_1, poly_2]})
        assert fake_state["search_area"]["geometry"]["coordinates"][0] == make_square(78.39, 17.41, 0.10)


def test_render_selected_search_area_uses_expander_and_code_json():
    import frontend.map_component as mc

    poly_feature = {
        "type": "Feature",
        "properties": {},
        "geometry": {"type": "Polygon", "coordinates": [make_square(78.39, 17.41, 0.05)]},
    }

    with patch.object(mc, "st") as mock_st:
        metric_cols = [MagicMock(), MagicMock(), MagicMock(), MagicMock()]
        detail_cols = [MagicMock(), MagicMock()]
        mock_st.columns.side_effect = [metric_cols, detail_cols]
        expander_ctx = MagicMock()
        mock_st.expander.return_value.__enter__.return_value = expander_ctx

        mc._render_selected_search_area(poly_feature)

        mock_st.json.assert_not_called()
        mock_st.expander.assert_called_once_with("View Polygon Coordinates (GeoJSON)", expanded=False)
        mock_st.code.assert_called_once()
        code_text = mock_st.code.call_args.args[0]
        assert mock_st.code.call_args.kwargs.get("language") == "json"
        parsed = json.loads(code_text)
        assert parsed["geometry"]["type"] == "Polygon"
        assert parsed["geometry"]["coordinates"][0] == make_square(78.39, 17.41, 0.05)
        metric_cols[0].metric.assert_called_once_with("Geometry Type", "Polygon")
        metric_cols[1].metric.assert_called_once_with("Vertices", "4")


def test_marker_management_helpers():
    import frontend.map_component as mc

    fake_state = {}
    with patch.object(mc, "st") as mock_st:
        mock_st.session_state = fake_state
        mc.add_marker("uav-1", 17.4126, 78.3977, label="UAV 1")
        assert "uav-1" in fake_state["map_markers"]
        mc.remove_marker("uav-1")
        assert "uav-1" not in fake_state["map_markers"]
        mc.add_marker("uav-2", 17.42, 78.40, label="UAV 2")
        mc.clear_markers()
        assert fake_state["map_markers"] == {}


def test_draw_interactive_map_binds_editable_polygon_and_clears():
    import streamlit_folium
    import frontend.map_component as mc

    poly_feature = {
        "type": "Feature",
        "properties": {},
        "geometry": {"type": "Polygon", "coordinates": [make_square(78.39, 17.41, 0.05)]},
    }
    fake_state = {"search_area": poly_feature, "map_markers": {}, "geo_map_key": 0}
    captured = {}

    def fake_st_folium(**kwargs):
        captured["fig"] = kwargs["fig"]
        captured["key"] = kwargs["key"]
        return None

    with patch.object(mc, "st") as mock_st, patch.object(mc, "st_folium", side_effect=fake_st_folium):
        mock_st.session_state = fake_state
        mock_st.columns.side_effect = [
            [MagicMock(), MagicMock()],  # main [3, 1] layout
            [MagicMock(), MagicMock(), MagicMock(), MagicMock()],  # metrics
            [MagicMock(), MagicMock()],  # centroid/bbox
        ]
        # Simulate Clear Polygon button clicked on col2
        mock_st.button.side_effect = [True, False]
        mc.draw_interactive_map(center=[17.4126, 78.3977], zoom=14)

        map_js = streamlit_folium._get_map_string(captured["fig"])
        assert "L.polygon(" in map_js
        assert "options.edit.featureGroup = drawnItems;" in map_js
        assert fake_state["search_area"] is None
        assert fake_state["geo_map_key"] == 1
        mock_st.rerun.assert_called_once()
