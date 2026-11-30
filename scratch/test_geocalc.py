import math
from pathlib import Path
import sys
# Ensure project root is in sys.path
project_root = Path(__file__).resolve().parents[1]
sys.path.append(str(project_root))

from frontend.map_component import _approx_area_km2, _perimeter_km, _centroid, _bbox, _validate_polygon

def deg_to_meters_lat(deg):
    return deg * 111_320.0

def deg_to_meters_lon(deg, lat):
    return deg * (40_075_000.0 * math.cos(math.radians(lat)) / 360.0)

# Define a small square 0.01° x 0.01° at latitude 0° (equator)
lat0 = 0.0
lon0 = 0.0
side = 0.01
square_coords = [
    [lon0, lat0],
    [lon0 + side, lat0],
    [lon0 + side, lat0 + side],
    [lon0, lat0 + side],
    [lon0, lat0],  # closed
]

# Reference area using planar conversion at avg lat (0°)
avg_lat = sum(pt[1] for pt in square_coords) / len(square_coords)
mx = deg_to_meters_lon(side, avg_lat)
my = deg_to_meters_lat(side)
ref_area_km2 = (mx * my) / 1_000_000

# Reference perimeter (4 sides)
ref_perim_km = 4 * math.sqrt((mx**2 + my**2)) / 1000  # each side length sqrt(dx^2+dy^2) in meters

# Compute via functions
calc_area = _approx_area_km2(square_coords)
calc_perim = _perimeter_km(square_coords)
calc_centroid = _centroid(square_coords[:-1])  # exclude duplicate last point for centroid
calc_bbox = _bbox(square_coords)

print('Reference area km²:', ref_area_km2)
print('Calculated area km²:', calc_area)
print('Reference perimeter km:', ref_perim_km)
print('Calculated perimeter km:', calc_perim)
print('Centroid (lon, lat):', calc_centroid)
print('BBox:', calc_bbox)

# Validate polygon geometry
valid = _validate_polygon({"type": "Polygon", "coordinates": [square_coords]})
print('Validation:', valid)
