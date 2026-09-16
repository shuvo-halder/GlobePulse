from unittest.mock import patch, MagicMock
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_health_check():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "healthy", "service": "AI Analysis Service"}

@patch("app.api.endpoints.analyze_news_task.delay")
def test_analyze_endpoint(mock_delay):
    mock_task = MagicMock()
    mock_task.id = "test-task-123"
    mock_delay.return_value = mock_task

    req_data = {
        "id": "test_id_123",
        "title": "Global Markets Rally Amid Positive Economic Data",
        "content": "Stocks surged on Wall Street today as new economic reports indicated inflation is cooling down.",
        "language": "en"
    }
    response = client.post("/api/v1/analysis/analyze", json=req_data)
    assert response.status_code == 200
    assert "task_id" in response.json()
    assert response.json()["task_id"] == "test-task-123"

@patch("app.api.endpoints.get_cache")
def test_get_analysis_result_found(mock_get_cache):
    mock_get_cache.return_value = {
        "news_id": "test_id_123",
        "summary": "Summary here",
        "sentiment_score": 0.8,
        "sentiment_label": "POSITIVE",
        "entities": [],
        "topics": [],
        "countries": ["US"],
        "event_type": "economy",
        "importance_score": 0.7,
        "ai_insights": "Some insights",
        "processed_at": "2026-09-16T19:00:00"
    }
    response = client.get("/api/v1/analysis/result/test_id_123")
    assert response.status_code == 200
    assert response.json()["news_id"] == "test_id_123"

@patch("app.api.endpoints.get_cache")
def test_get_analysis_result_not_found(mock_get_cache):
    mock_get_cache.return_value = None
    response = client.get("/api/v1/analysis/result/nonexistent")
    assert response.status_code == 404
