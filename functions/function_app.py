"""Azure Functions v2 app: dispatcher (Event Grid) + worker (Queue) + recent (HTTP)."""
import json
import logging
import os
import time

import azure.functions as func

try:  # Azure Monitor OpenTelemetry (host.json telemetryMode = OpenTelemetry)
    from azure.monitor.opentelemetry import configure_azure_monitor
    if os.getenv("APPLICATIONINSIGHTS_CONNECTION_STRING"):
        configure_azure_monitor()
except ImportError:  # local run without the package
    pass
import pipeline_logic as pl
import requests
from azure.cosmos import CosmosClient
from azure.cosmos import exceptions as cosmos_exc
from azure.identity import DefaultAzureCredential
from azure.storage.blob import BlobServiceClient, ContentSettings
from azure.storage.queue import QueueClient, TextBase64EncodePolicy
from opentelemetry import metrics

app = func.FunctionApp()
log = logging.getLogger("pipeline")

# ---- configuration (application settings only - no secrets) ----
ACCOUNT = os.getenv("AzureWebJobsStorage__accountName", "")
BLOB_URL = os.getenv("STORAGE_ACCOUNT_URL_BLOB") or f"https://{ACCOUNT}.blob.core.windows.net"
QUEUE_URL = os.getenv("STORAGE_ACCOUNT_URL_QUEUE") or f"https://{ACCOUNT}.queue.core.windows.net"
QUEUE_NAME = "inference-requests"
MAX_BYTES = int(os.getenv("MAX_FILE_BYTES", str(1024 * 1024)))
MAX_ROWS = int(os.getenv("MAX_ROWS", "500"))
API_URL = os.getenv("API_URL", "").rstrip("/")
ALLOWED_ORIGIN = os.getenv("ALLOWED_ORIGIN", "")
COSMOS_ENDPOINT = os.getenv("COSMOS_ENDPOINT", "")
COSMOS_DB = os.getenv("COSMOS_DATABASE", "pipeline")
COSMOS_CONTAINER = os.getenv("COSMOS_CONTAINER", "inferences")
MAX_DEQUEUE = 5

# ---- custom metrics ----
meter = metrics.get_meter("pipeline-functions")
m_files = meter.create_counter("files_processed_total", description="Files scored")
m_rejected = meter.create_counter("files_rejected_total", description="Files rejected")
m_latency = meter.create_histogram("worker_inference_latency_ms", unit="ms",
                                   description="ML API call latency seen by the worker")
m_errors = meter.create_counter("worker_errors_total", description="Worker failures")

# ---- lazily created, reused clients (warm instances reuse them) ----
_cache: dict = {}
_http = requests.Session()  # reused HTTP client (keep-alive)


def _cred():
    return _cache.setdefault("cred", DefaultAzureCredential())


def blobs() -> BlobServiceClient:
    return _cache.setdefault("blob", BlobServiceClient(BLOB_URL, credential=_cred()))


def queue() -> QueueClient:
    if "queue" not in _cache:  # messages are base64 encoded, as the Functions queue trigger expects
        _cache["queue"] = QueueClient(QUEUE_URL, QUEUE_NAME, credential=_cred(),
                                      message_encode_policy=TextBase64EncodePolicy())
    return _cache["queue"]


def cosmos():
    if "cosmos" not in _cache:
        client = CosmosClient(COSMOS_ENDPOINT, credential=_cred())
        _cache["cosmos"] = client.get_database_client(COSMOS_DB).get_container_client(COSMOS_CONTAINER)
    return _cache["cosmos"]


# =========================== 1. dispatcher ===========================
@app.function_name("dispatcher")
@app.event_grid_trigger(arg_name="event")
def dispatcher(event: func.EventGridEvent):
    data = event.get_json()
    name = pl.blob_name_from_subject(event.subject)
    etag, size = data.get("eTag", ""), int(data.get("contentLength", 0))
    log.info("dispatcher: received %s (%s bytes)", name, size)

    reason = pl.validate_upload(name, size, MAX_BYTES)
    if reason is None:  # schema check needs the content (small: capped by MAX_BYTES)
        content = blobs().get_blob_client("input", name).download_blob().readall()
        _, reason = pl.parse_reviews(content, MAX_ROWS)

    if reason:
        reject(name, etag, reason)
        return
    queue().send_message(pl.queue_message(name, etag, size))
    log.info("dispatcher: queued %s", name)


def reject(name: str, etag: str, reason: str):
    """Copy to rejected/ (reason stored as blob metadata + .reason.json) and record it."""
    src = blobs().get_blob_client("input", name)
    dst = blobs().get_blob_client("rejected", name)
    dst.upload_blob(src.download_blob().readall(), overwrite=True,
                    metadata={"reason": reason[:200].encode("ascii", "replace").decode()})
    blobs().get_blob_client("rejected", f"{name}.reason.json").upload_blob(
        json.dumps({"file": name, "reason": reason, "timestamp": pl.utcnow()}), overwrite=True,
        content_settings=ContentSettings(content_type="application/json"))
    cosmos().upsert_item(pl.build_status_doc(name, etag, "rejected", reason))
    m_rejected.add(1)
    log.warning("dispatcher: REJECTED %s - %s", name, reason)


# ============================ 2. worker ==============================
@app.function_name("worker")
@app.queue_trigger(arg_name="msg", queue_name=QUEUE_NAME, connection="AzureWebJobsStorage")
def worker(msg: func.QueueMessage):
    t0 = time.perf_counter()
    body = json.loads(msg.get_body().decode())
    name, etag, doc_id = body["blobName"], body["etag"], body["id"]
    try:
        # Idempotency: same blob name + ETag -> same id; already done => skip.
        try:
            cosmos().read_item(doc_id, partition_key=name)
            log.info("worker: duplicate message for %s (%s) - skipped", name, doc_id)
            return
        except cosmos_exc.CosmosResourceNotFoundError:
            pass

        content = blobs().get_blob_client("input", name).download_blob().readall()
        reviews, err = pl.parse_reviews(content, MAX_ROWS)
        if err:  # should have been caught by the dispatcher; do not retry forever
            cosmos().upsert_item(pl.build_status_doc(name, etag, "rejected", err))
            log.error("worker: invalid content for %s: %s", name, err)
            return

        t1 = time.perf_counter()
        resp = _http.post(f"{API_URL}/predict", json={"texts": reviews}, timeout=(5, 30))
        resp.raise_for_status()  # non-2xx -> exception -> retry (up to maxDequeueCount)
        api_ms = (time.perf_counter() - t1) * 1000
        result = resp.json()

        doc = pl.build_result_doc(name, etag, reviews, result["predictions"], result["model_version"],
                                  api_ms, (time.perf_counter() - t0) * 1000)
        full = {**doc, "results": [{"text": r[:200], **p}
                                   for r, p in zip(reviews, result["predictions"], strict=True)]}
        blobs().get_blob_client("output", doc["outputBlob"]).upload_blob(
            json.dumps(full), overwrite=True,
            content_settings=ContentSettings(content_type="application/json"))
        cosmos().upsert_item(doc)  # upsert => safe to repeat

        m_files.add(1)
        m_latency.record(api_ms)
        log.info("worker_done file=%s rows=%d api_ms=%.0f total_ms=%.0f", name, doc["rows"],
                 api_ms, doc["durationMs"])
    except Exception as exc:
        m_errors.add(1)
        log.error("worker_failed file=%s attempt=%s error=%s", name, msg.dequeue_count, exc)
        if msg.dequeue_count >= MAX_DEQUEUE:  # last attempt: message goes to the poison queue next
            try:
                cosmos().upsert_item(pl.build_status_doc(name, etag, "failed", str(exc)[:300]))
            except Exception:  # never mask the original error
                log.exception("could not record failed status")
        raise


# ============================ 3. recent ==============================
def _cors_headers(req: func.HttpRequest) -> dict:
    origin = req.headers.get("Origin", "")
    if ALLOWED_ORIGIN and origin == ALLOWED_ORIGIN:  # restricted to the dashboard origin only
        return {"Access-Control-Allow-Origin": origin, "Vary": "Origin"}
    return {}


@app.function_name("recent")
@app.route(route="recent", methods=["GET", "OPTIONS"], auth_level=func.AuthLevel.ANONYMOUS)
def recent(req: func.HttpRequest) -> func.HttpResponse:
    headers = _cors_headers(req)
    if req.method == "OPTIONS":
        headers.update({"Access-Control-Allow-Methods": "GET", "Access-Control-Max-Age": "600"})
        return func.HttpResponse(status_code=204, headers=headers)
    try:
        items = list(cosmos().query_items(
            "SELECT TOP 20 c.id, c.fileName, c.timestamp, c.status, c.reason, c.rows, c.positive, "
            "c.negative, c.prediction, c.confidence, c.modelVersion, c.durationMs "
            "FROM c ORDER BY c.timestamp DESC", enable_cross_partition_query=True))
    except Exception:
        log.exception("recent: query failed")
        return func.HttpResponse(json.dumps({"error": "database_unavailable"}), status_code=503,
                                 mimetype="application/json", headers=headers)
    return func.HttpResponse(json.dumps({"count": len(items), "items": items}),
                             mimetype="application/json", headers={**headers, "Cache-Control": "no-store"})
