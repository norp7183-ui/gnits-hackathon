import sys, os, importlib.util

# Ensure project root is on sys.path (should already be cwd)
project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
if project_root not in sys.path:
    sys.path.insert(0, project_root)

# Load the map_component module directly
module_path = os.path.join(project_root, 'frontend', 'map_component.py')
spec = importlib.util.spec_from_file_location('map_component', module_path)
map_component = importlib.util.module_from_spec(spec)
spec.loader.exec_module(map_component)

# Alias the callback for convenience
_draw_polygon_callback = map_component._draw_polygon_callback

import streamlit as st

# Clear session state for clean test
st.session_state.clear()

# Test 1: empty dict
_draw_polygon_callback({})
print('Test1 search_area:', st.session_state.get('search_area'))

# Test 2: None
_draw_polygon_callback(None)
print('Test2 search_area:', st.session_state.get('search_area'))

# Test 3: polygon data
polygon = {
    "type": "Feature",
    "geometry": {"type": "Polygon", "coordinates": [[[0,0],[1,0],[1,1],[0,1],[0,0]]]},
    "properties": {}
}
_draw_polygon_callback({"all_drawings": [polygon]})
print('Test3 search_area type:', type(st.session_state.get('search_area')))
print('Test3 geometry:', st.session_state.get('search_area').get('geometry'))
