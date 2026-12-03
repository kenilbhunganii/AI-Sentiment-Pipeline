import pytest
from fastapi.testclient import TestClient
from main import app, clean_text


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:  # runs lifespan -> loads the real model
        yield c


def test_predict_success(client):
    r = client.post("/predict", json={"text": "I love this product, it works perfectly"})
    assert r.status_code == 200
    body = r.json()
    assert body["count"] == 1 and body["model_version"] == "1.0.0"
    assert body["predictions"][0]["label"] == "positive"
    assert 0 <= body["predictions"][0]["confidence"] <= 1


def test_predict_negative(client):
    r = client.post("/predict", json={"text": "Terrible, awful and a complete waste of money"})
    assert r.json()["predictions"][0]["label"] == "negative"


def test_predict_batch(client):
    r = client.post("/predict", json={"texts": ["great food", "horrible service", "loved it"]})
    assert r.status_code == 200 and r.json()["count"] == 3


@pytest.mark.parametrize("payload", [
    {"text": ""}, {"text": "   "}, {"text": 123}, {"texts": []}, {},
    {"text": "a", "texts": ["b"]}, {"unknown": "x"}, {"text": "x" * 5001},
])
def test_invalid_input_422(client, payload):
    r = client.post("/predict", json=payload)
    assert r.status_code == 422
    assert r.json()["error"] == "validation_error"


def test_missing_body_422(client):
    r = client.post("/predict")
    assert r.status_code == 422


def test_malformed_json_422(client):
    r = client.post("/predict", content="{not json", headers={"Content-Type": "application/json"})
    assert r.status_code == 422


def test_health_and_version(client):
    h = client.get("/health").json()
    assert h["status"] == "ok" and h["model_loaded"] is True and h["model_load_seconds"] >= 0
    v = client.get("/version").json()
    assert v == {"api_version": "1.0.0", "model_version": "1.0.0"}


def test_metrics_counts_calls(client):
    before = client.get("/metrics").json()["predict_calls"]
    client.post("/predict", json={"text": "good"})
    after = client.get("/metrics").json()
    assert after["predict_calls"] == before + 1 and after["avg_latency_ms"] > 0


def test_clean_text_matches_training_preprocess():
    pre = pytest.importorskip("preprocess", reason="needs model/ on path")
    for s in ["Great <b>product</b>!! http://x.io", "It's  OK...", "ÉCOLE 100%"]:
        assert clean_text(s) == pre.clean_text(s)
