import sys, os, traceback
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from src.geo import utils as u


from src.geo import utils as u

# Helper to mimic pytest.approx
class approx:
    def __init__(self, expected, rel=1e-6, abs=0.0):
        self.expected = expected
        self.rel = rel
        self.abs = abs
    def __eq__(self, other):
        return abs(other - self.expected) <= max(self.abs, self.rel * abs(self.expected))

def make_square(lon, lat, size_deg):
    return [
        [lon, lat],
        [lon + size_deg, lat],
        [lon + size_deg, lat + size_deg],
        [lon, lat + size_deg],
        [lon, lat],
    ]

def run():
    failures = []
    try:
        assert u.haversine(0,0,0,0) == approx(0.0, rel=1e-9)
    except AssertionError:
        failures.append('haversine zero')
    try:
        assert u.haversine(0,0,0,1) == approx(111.19, rel=0.01)
    except AssertionError:
        failures.append('haversine 1deg lat')
    # perimeter
    try:
        perim = u.perimeter_km(make_square(0,0,1))
        assert perim == approx(4*111.19, rel=0.02)
    except AssertionError:
        failures.append('perimeter square equator')
    # area equator
    try:
        area = u.area_km2(make_square(0,0,1))
        expected = (111_320 * 111_320) / 1_000_000
        assert area == approx(expected, rel=0.05)
    except AssertionError:
        failures.append('area square equator')
    # area lat17
    try:
        area = u.area_km2(make_square(0,17,1))
        m_per_deg_lat = 111_320
        m_per_deg_lon = 111_320 * __import__('math').cos(__import__('math').radians(17))
        expected = (m_per_deg_lat * m_per_deg_lon) / 1_000_000
        assert area == approx(expected, rel=0.05)
    except AssertionError:
        failures.append('area square lat17')
    # centroid & bbox
    try:
        coords = make_square(-10,5,2)
        cent = u.centroid(coords)
        assert cent[0] == approx(-9.0, rel=1e-6)
        assert cent[1] == approx(6.0, rel=1e-6)
        bbox = u.bounding_box(coords)
        assert bbox == (-10,5,-8,7)
    except AssertionError:
        failures.append('centroid/bbox')
    # vertex count
    try:
        assert u.vertex_count(make_square(0,0,1)) == 4
        assert u.vertex_count(make_square(0,0,1)[:-1]) == 4
    except AssertionError:
        failures.append('vertex count')
    # validate polygon
    try:
        poly = {"type":"Polygon","coordinates":[make_square(0,0,1)]}
        assert u.validate_geojson_polygon(poly) is True
    except AssertionError:
        failures.append('validate valid')
    try:
        poly = {"type":"LineString","coordinates":[]}
        assert not u.validate_geojson_polygon(poly)
    except AssertionError:
        failures.append('validate wrong type')
    try:
        poly = {"type":"Polygon","coordinates":[[[0,0],[1,1],[0,1],[1,0],[0,0]]]} # self intersect
        assert not u.validate_geojson_polygon(poly)
    except AssertionError:
        failures.append('validate self intersect')
    try:
        poly = {"type":"Polygon","coordinates":[[[0,0],[1,0],[1,1],[0,1]]]} # missing closure
        assert not u.validate_geojson_polygon(poly)
    except AssertionError:
        failures.append('validate missing closure')
    if failures:
        print('FAILURES:')
        for f in failures:
            print(' -', f)
        sys.exit(1)
    else:
        print('All geospatial tests passed')

if __name__ == '__main__':
    run()
