# API documentation

Base URL for the local demo: `http://localhost:8000`. Interactive OpenAPI pages are served by FastAPI at `/docs` and `/openapi.json`.

## `GET /health`

Returns 200 when the model is loaded.

```json
{"status":"ok","model_loaded":true,"model_load_seconds":1.151}
```

Returns 503 `{"status":"unavailable","model_loaded":false,"model_load_seconds":0.0}` before the model is loaded.

## `GET /version`

```json
{"api_version":"1.0.0","model_version":"1.0.0"}
```

## `POST /predict`

Send exactly one of `text` (string, 1 to 5,000 non-blank characters) or `texts` (list of 1 to 500 such strings). Unknown fields are rejected.

```bash
curl -s http://localhost:8000/predict -H "Content-Type: application/json" \
     -d '{"text":"The battery life is excellent."}'
```

```json
{"model_version":"1.0.0","count":1,"predictions":[{"label":"positive","confidence":0.9981}],"duration_ms":1.2}
```

Batch request `{"texts":["great food","horrible service"]}` returns `count: 2` and one prediction per input, in order.

| Field | Type | Meaning |
|---|---|---|
| `label` | `"positive"` or `"negative"` | predicted class |
| `confidence` | float 0 to 1 | model probability of the predicted class (`predict_proba` maximum, rounded to 4 decimals) |
| `duration_ms` | float | model time for the whole request, not network time |
| `model_version` | string | version of the loaded model |

## `GET /metrics`

In-process counters since the API started (they reset on restart):

```json
{"predict_calls":10,"reviews_scored":14,"errors":0,"avg_latency_ms":1.94,"uptime_seconds":118.0}
```

## Errors

| Status | Body | Cause |
|---|---|---|
| 422 | `{"error":"validation_error","detail":[{"loc":[...],"msg":"...","type":"..."}]}` | blank or oversized text, both or neither of `text` and `texts`, unknown field, wrong type, missing or malformed JSON body |
| 500 | `{"error":"internal_error","detail":"unexpected error"}` | unhandled exception; counted in `errors` |
| 503 | see `/health` | model not loaded |

## CORS

Disabled by default. Set `CORS_ALLOWED_ORIGINS` (comma-separated) to allow `GET` and `POST` with the `Content-Type` header from those origins, for example `http://localhost:8080` for the local dashboard.

## Azure Function `GET /api/recent` (not deployed)

Returns `{"count": n, "items": [...]}` with up to 20 documents ordered by timestamp (fields: `id`, `fileName`, `timestamp`, `status`, `reason`, `rows`, `positive`, `negative`, `prediction`, `confidence`, `modelVersion`, `durationMs`). Returns 503 `{"error":"database_unavailable"}` if Cosmos DB cannot be queried. CORS is restricted to `ALLOWED_ORIGIN`. It never returns review text.
