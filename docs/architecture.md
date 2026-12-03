# Architecture

Team: Bhungani Kenil Shaileshbhai, Venil Virani, Dhruv Virani.

![Architecture diagram](assets/architecture.svg)

## Status legend

- **Verified locally**: executed in the authoring environment (tests and a live run).
- **Unit-tested**: code and its logic are covered by automated tests; the Azure runtime was not executed.
- **Not deployed**: requires Azure resources that do not exist for this project.

## Components

| # | Component | Role | Implementation | Status |
|---|---|---|---|---|
| 1 | Blob Storage, `input/` | receives uploaded CSV files; `output/`, `rejected/`, `models/` containers and versioning are created by `infra/deploy.ps1` | `infra/deploy.ps1` | Not deployed |
| 2 | Event Grid system topic | raises `Microsoft.Storage.BlobCreated`, filtered on `/blobServices/default/containers/input/` | `infra/post-deploy.ps1` | Not deployed |
| 3 | Dispatcher function | validates extension (`.csv`), size (default 1 MB) and schema (header `text` or `review`, UTF-8, at most 500 non-empty rows); invalid files are copied to `rejected/` with a reason, valid ones become a queue message | `functions/function_app.py`, `functions/pipeline_logic.py` | Unit-tested (pure logic); trigger not executed |
| 4 | Storage Queue `inference-requests` (+ `-poison`) | decouples detection from processing; `maxDequeueCount = 5` in `host.json`, then the poison queue | `functions/host.json` | Not deployed |
| 5 | Worker function | reads the queue message, skips already processed items, calls `POST /predict`, writes `output/<file>.<id8>.json` and one Cosmos DB document | `functions/function_app.py` | Unit-tested (message and document builders); trigger not executed |
| 6 | ML API | FastAPI app loading `model-1.0.0.joblib` | `api/main.py`, `api/Dockerfile` | Verified locally (tests, live run); container build not executed |
| 7 | Output storage | `output/` JSON results, `rejected/` files with `.reason.json`; Cosmos DB `pipeline/inferences` for metadata (partition key `/fileName`) | `functions/function_app.py` | Not deployed |
| 8 | Dashboard | static site that shows API health, prediction, model evaluation and, when configured, `GET /api/recent` | `web/` | Verified locally; pipeline feed not configured |
| 9 | Monitoring | OpenTelemetry in API and Functions, exported to Application Insights only when `APPLICATIONINSIGHTS_CONNECTION_STRING` is set | `api/main.py`, `functions/function_app.py`, `functions/host.json` | Instrumentation present; export not run |
| 10 | CI/CD | `ci.yml` (ruff, pytest, image build, GHCR push on `main`) and `deploy.yml` (OIDC login, Container Apps update, Function deployment, dashboard upload, smoke test) | `.github/workflows/` | Written, not executed |

## Data flow

1. A user uploads `reviews.csv` to `input/`.
2. Event Grid delivers a `BlobCreated` event to the dispatcher.
3. The dispatcher validates the file. Invalid: copy to `rejected/` plus `.reason.json`, and a `rejected` status document. Valid: one message to `inference-requests`.
4. The worker computes the item id `sha256(blobName|ETag)[:32]`. If a document with this id exists, the message is a duplicate and is skipped.
5. The worker posts all reviews to `/predict` (timeout 5 s connect, 30 s read), then writes the result JSON to `output/` and upserts the Cosmos DB document (counts, dominant sentiment, mean confidence, model version, durations).
6. `GET /api/recent` returns the latest 20 documents; the dashboard polls it every 30 seconds.

## Message formats

See the example Event Grid event and queue message in the [README](../README.md#pipeline-details-requires-azure).

## Identity and secrets

- Function App system-assigned identity with Storage Blob Data Owner, Storage Queue Data Contributor and the Cosmos DB built-in data contributor role; no connection strings in application settings.
- GitHub Actions authenticates with a user-assigned managed identity and OIDC federation, Contributor on the resource group only. Only identifiers (`AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`) are stored in GitHub.
- Role assignments are created once by the subscription owner (`infra/setup-identity.ps1`).

## Idempotency and failure modes

| Failure | Behaviour |
|---|---|
| API down, timeout or non-2xx | worker raises, message becomes visible again after 30 s, up to 5 deliveries, then `inference-requests-poison`; on the last attempt a `failed` document is written |
| Invalid upload | file copied to `rejected/` with reason, `rejected` document |
| Duplicate delivery | same id found in Cosmos DB, skipped |
| Cosmos DB unavailable | `/api/recent` returns 503 `database_unavailable`; the dashboard shows an error banner and retries |
| Re-upload of the same name | new ETag, new id, processed again by design |

Delivery is at-least-once; idempotency makes the effect once.

## What the local demo covers

Components 6 and 8 run locally together. Components 1 to 5, 7, 9 and 10 need Azure or GitHub and are only demonstrable as code, unit tests and documentation until deployed.
