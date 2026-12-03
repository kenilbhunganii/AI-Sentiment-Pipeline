"""Sentiment inference API (FastAPI)."""
import logging
import os
import re
import time
from contextlib import asynccontextmanager
from pathlib import Path

import joblib
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from schemas import (
    HealthResponse,
    MetricsResponse,
    PredictRequest,
    PredictResponse,
    VersionResponse,
)

HERE = Path(__file__).resolve().parent
API_VERSION = os.getenv("API_VERSION") or (HERE / "VERSION").read_text().strip()
MODEL_VERSION = os.getenv("MODEL_VERSION", "1.0.0")
MODEL_PATH = Path(os.getenv("MODEL_PATH", HERE.parent / "model" / f"model-{MODEL_VERSION}.joblib"))
LABELS = {0: "negative", 1: "positive"}

log = logging.getLogger("api")
state = {"model": None, "load_seconds": 0.0, "started": time.time(),
         "calls": 0, "reviews": 0, "errors": 0, "latency_sum_ms": 0.0}

# --- OpenTelemetry: Azure Monitor distro only if a connection string is configured.
meter = inferences = latency_hist = error_counter = None
if os.getenv("APPLICATIONINSIGHTS_CONNECTION_STRING"):
    from azure.monitor.opentelemetry import configure_azure_monitor
    configure_azure_monitor(logger_name="api")
from opentelemetry import metrics  # noqa: E402  (API package, no-op without a provider)

meter = metrics.get_meter("sentiment-api")
inferences = meter.create_counter("inferences_total", description="Reviews scored")
latency_hist = meter.create_histogram("inference_latency_ms", unit="ms",
                                      description="Model latency per /predict call")
error_counter = meter.create_counter("inference_errors_total", description="Failed /predict calls")


def clean_text(text: str) -> str:
    """Must stay identical to model/preprocess.py::clean_text (parity test exists)."""
    text = str(text).lower()
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"http\S+|www\.\S+", " ", text)
    text = re.sub(r"[^a-z0-9\s']", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


@asynccontextmanager
async def lifespan(app: FastAPI):
    t0 = time.perf_counter()
    state["model"] = joblib.load(MODEL_PATH)
    state["model"].predict(["warm up"])  # first call is slower; do it before serving
    state["load_seconds"] = round(time.perf_counter() - t0, 3)
    log.info("model loaded in %ss", state["load_seconds"])
    yield


app = FastAPI(title="Sentiment API", version=API_VERSION, lifespan=lifespan)

# CORS configuration for the local dashboard
allowed_origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ALLOWED_ORIGINS",
        "http://127.0.0.1:5500,http://localhost:5500"
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def validation_handler(_: Request, exc: RequestValidationError):
    errors = [{"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]} for e in exc.errors()]
    return JSONResponse(status_code=422, content={"error": "validation_error", "detail": errors})


@app.exception_handler(Exception)
async def unhandled_handler(_: Request, exc: Exception):
    state["errors"] += 1
    error_counter.add(1)
    log.exception("unhandled error")
    return JSONResponse(status_code=500, content={"error": "internal_error", "detail": "unexpected error"})


@app.get("/health", response_model=HealthResponse)
def health():
    loaded = state["model"] is not None
    if not loaded:
        return JSONResponse(status_code=503, content={"status": "unavailable", "model_loaded": False,
                                                      "model_load_seconds": 0.0})
    return HealthResponse(status="ok", model_loaded=True, model_load_seconds=state["load_seconds"])


@app.get("/version", response_model=VersionResponse)
def version():
    return VersionResponse(api_version=API_VERSION, model_version=MODEL_VERSION)


@app.post("/predict", response_model=PredictResponse)
def predict(req: PredictRequest):
    texts = [req.text] if req.text is not None else req.texts
    t0 = time.perf_counter()
    proba = state["model"].predict_proba([clean_text(t) for t in texts])
    ms = (time.perf_counter() - t0) * 1000
    state["calls"] += 1
    state["reviews"] += len(texts)
    state["latency_sum_ms"] += ms
    inferences.add(len(texts))
    latency_hist.record(ms)
    preds = [{"label": LABELS[int(p.argmax())], "confidence": round(float(p.max()), 4)} for p in proba]
    return PredictResponse(model_version=MODEL_VERSION, count=len(preds), predictions=preds,
                           duration_ms=round(ms, 3))


@app.get("/metrics", response_model=MetricsResponse)
def metrics_endpoint():
    calls = state["calls"]
    return MetricsResponse(predict_calls=calls, reviews_scored=state["reviews"], errors=state["errors"],
                           avg_latency_ms=round(state["latency_sum_ms"] / calls, 3) if calls else 0.0,
                           uptime_seconds=round(time.time() - state["started"], 1))
