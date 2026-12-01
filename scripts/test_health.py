from fastapi.testclient import TestClient
from src.app import app


if __name__ == "__main__":
    client = TestClient(app)
    resp = client.get('/api/health')
    print('Status:', resp.status_code)
    print('JSON:', resp.json())
