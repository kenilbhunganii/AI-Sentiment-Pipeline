# Architecture

| # | Component | Choice | Why |
|---|---|---|---|
| 1 | Blob Storage (`input/ output/ rejected/ models/`, versioning on) | Standard LRS, hot | cheapest, versioning keeps overwritten inputs |
| 2 | Event Grid system topic → `dispatcher` | `BlobCreated`, prefix `input/` | push-based, free tier; prefix avoids loops from `output/`/`rejected/` |
| 3 | Storage Queue `inference-requests` (+ `-poison`) | included in storage | decoupling, retries, DLQ without extra service |
| 4 | Function App (Flex Consumption, Py 3.12, 512 MB) | dispatcher / worker / recent in one app | a Flex plan holds one app; one place to deploy and monitor |
| 5 | ML API on Container Apps | 0.25 vCPU / 0.5 GiB, 0–2 replicas | scale to zero = $0 idle |
| 6 | Cosmos DB Free Tier | db `pipeline` 400 RU/s shared, container `inferences`, PK `/fileName` | one doc per file; point reads for idempotency |
| 7 | Dashboard | static site in `$web` + `GET /api/recent` | works in any region, ≈ $0 |
| 8 | Observability | Log Analytics (0.2 GB/day cap) + workspace-based App Insights | OpenTelemetry in API and Functions |

**Identity**: Function App system-assigned identity → *Storage Blob Data Owner*, *Storage Queue Data Contributor*, Cosmos *Built-in Data
Contributor*; no connection strings in settings. GitHub Actions → user-assigned identity with OIDC federation, Contributor on the
resource group only. The only config in Container Apps that is secret-like (App Insights connection string) is injected at deploy time as a Container Apps secret.

**Idempotency**: `id = sha256(blobName|ETag)`. Re-delivered queue message → worker finds the item → skips. Re-upload with new content → new ETag → new item.
Re-upload identical name+content produces a new ETag as well (blob rewritten), so it is processed again by design.

**Failure modes**: API down/timeouts/5xx → exception → queue retry (visibility timeout 30 s) → after 5 deliveries poison queue.
Invalid file → `rejected/`. Cosmos unavailable → `/api/recent` returns 503 and the dashboard shows an error banner and retries.
**Security notes**: `recent` is anonymous read-only (assignment design); it returns metadata only, never review text.
