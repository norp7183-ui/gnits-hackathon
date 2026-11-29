import sys, pytest, json
if __name__ == '__main__':
    # Run pytest programmatically and capture results
    exit_code = pytest.main(['-vv', 'tests/test_api.py'])
    print('pytest exit code', exit_code)
