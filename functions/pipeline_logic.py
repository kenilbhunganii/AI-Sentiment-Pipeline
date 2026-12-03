"""Pure, SDK-free pipeline logic (unit-testable without Azure)."""
import csv
import hashlib
import io
import json
from datetime import UTC, datetime

ALLOWED_EXT = (".csv",)
TEXT_COLUMNS = ("text", "review")  # accepted header names (first match wins)
INPUT_PREFIX = "/blobServices/default/containers/input/blobs/"


def utcnow() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def blob_name_from_subject(subject: str) -> str:
    if not subject.startswith(INPUT_PREFIX):
        raise ValueError(f"unexpected event subject: {subject}")
    return subject[len(INPUT_PREFIX):]


def item_id(blob_name: str, etag: str) -> str:
    """Idempotency key = blob name + ETag (hashed: ids cannot contain '/')."""
    return hashlib.sha256(f"{blob_name}|{etag}".encode()).hexdigest()[:32]


def parse_reviews(content: bytes, max_rows: int):
    """-> (reviews, error). Validates schema; returns error string or None."""
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        return None, "file is not valid UTF-8"
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        return None, "empty file or missing header row"
    cols = {(c or "").strip().lower(): c for c in reader.fieldnames}
    col = next((cols[c] for c in TEXT_COLUMNS if c in cols), None)
    if col is None:
        return None, f"schema error: header must contain one of {list(TEXT_COLUMNS)}"
    reviews = []
    try:
        for row in reader:
            value = (row.get(col) or "").strip()
            if value:
                reviews.append(value[:5000])
            if len(reviews) > max_rows:
                return None, f"too many rows (max {max_rows})"
    except csv.Error as exc:
        return None, f"malformed CSV: {exc}"
    if not reviews:
        return None, "no non-empty reviews found"
    return reviews, None


def validate_upload(blob_name: str, size: int, max_bytes: int):
    """Cheap checks before downloading the blob. -> error string or None."""
    if not blob_name.lower().endswith(ALLOWED_EXT):
        return f"extension not allowed (allowed: {', '.join(ALLOWED_EXT)})"
    if size <= 0:
        return "file is empty"
    if size > max_bytes:
        return f"file too large ({size} bytes > {max_bytes})"
    return None


def queue_message(blob_name: str, etag: str, size: int) -> str:
    return json.dumps({"id": item_id(blob_name, etag), "blobName": blob_name, "etag": etag,
                       "size": size, "timestamp": utcnow()})


def build_result_doc(blob_name, etag, reviews, predictions, model_version, api_ms, total_ms):
    pos = sum(1 for p in predictions if p["label"] == "positive")
    neg = len(predictions) - pos
    conf = sum(p["confidence"] for p in predictions) / len(predictions)
    return {
        "id": item_id(blob_name, etag), "fileName": blob_name, "etag": etag,
        "timestamp": utcnow(), "status": "completed", "rows": len(predictions),
        "positive": pos, "negative": neg,
        "prediction": "positive" if pos >= neg else "negative",  # dominant sentiment
        "confidence": round(conf, 4), "modelVersion": model_version,
        "apiDurationMs": round(api_ms, 1), "durationMs": round(total_ms, 1),
        "outputBlob": f"{blob_name}.{item_id(blob_name, etag)[:8]}.json",
    }


def build_status_doc(blob_name, etag, status, reason):
    return {"id": item_id(blob_name, etag), "fileName": blob_name, "etag": etag,
            "timestamp": utcnow(), "status": status, "reason": reason, "rows": 0,
            "positive": 0, "negative": 0}
