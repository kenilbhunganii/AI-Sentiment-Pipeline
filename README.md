# AI Sentiment Analysis Pipeline — event-driven ML on Azure

ECE Paris · Distributed Systems and AI · Capstone 2026–2027 · individual project.
Upload a CSV of customer reviews → Azure validates it, queues it, scores it with a containerised ML API,
stores the result and shows it in a dashboard. Budget cap $25 (target < $5).

> **Status legend** used in this repo: ✅ verified locally · 🟡 written, not executable without Azure/Docker
> (unverified) · 📸 evidence you must collect yourself. Nothing marked 📸 has been fabricated.

## Architecture
```mermaid
flowchart LR
  U[User] -->|1 upload CSV| B[(Blob input/)]
  B -->|2 BlobCreated| EG[Event Grid system topic]
  EG --> D[Function: dispatcher]
  D -->|invalid| R[(Blob rejected/ + reason)]
  D -->|valid: JSON msg| Q[[Queue inference-requests]]
  Q -->|3| W[Function: worker]
  Q -. 5 failed attempts .-> P[[inference-requests-poison]]
  W -->|4 HTTPS /predict| API[Container Apps: FastAPI + model-1.0.0, 0..2 replicas]
  W -->|5| O[(Blob output/ JSON)]
  W -->|6 upsert| C[(Cosmos DB Free Tier: pipeline/inferences)]
  DASH[Static dashboard in Blob $web] -->|every 30 s| RC[Function: recent GET /api/recent]
  RC --> C
  subgraph Cross-cutting
    AI[Application Insights + Log Analytics 0.2 GB/day] ; GH[GitHub Actions CI/CD, OIDC, managed identity]
  end
```
Details: [docs/architecture.md](docs/architecture.md).

## Machine learning (✅ trained and evaluated locally)
* **Task**: binary sentiment (positive / negative) of short reviews.
* **Dataset**: UCI *Sentiment Labelled Sentences* (Amazon, IMDb, Yelp; Kotzias et al., KDD 2015), 3 × 1,000 sentences,
  < 1 MB, licence CC BY 4.0 (as stated on the UCI page — re-check when citing). After cleaning and duplicate removal:
  **2,972** rows (1,486 pos / 1,486 neg); **2,377 train / 595 test** (stratified, seed 42).
* **Model**: TF-IDF → Logistic Regression (selected by 5-fold CV F1 on the training set), compared with Multinomial NB and a
  majority-class baseline. Test set used once.

| Model (test set, n = 595) | Accuracy | Precision | Recall | F1 | CV F1 (train) |
|---|---|---|---|---|---|
| Majority-class baseline | 0.4992 | 0.4992 | 1.0000 | 0.6659 | – |
| Multinomial Naive Bayes | 0.8185 | 0.8203 | 0.8148 | 0.8176 | 0.8202 |
| **Logistic Regression (selected)** | **0.8437** | **0.8377** | **0.8519** | **0.8447** | 0.8253 |

Confusion matrix (LR; rows = true neg/pos, cols = predicted neg/pos): `[[249, 49], [44, 253]]`.
Artefact `model/model-1.0.0.joblib`: **0.068 MB** (limit 100 MB); CPU single-review inference mean **0.52 ms**, p95 0.66 ms
(limit 1 s). **Model version 1.0.0.** Full numbers: `model/evaluation_report.json`. Reproduce: `python model/train.py`.
Caveat: ~84 % accuracy on short, three-domain sentences — adequate for the pipeline demonstration, not a production claim.

## API (✅ tests + live local run; 🟡 Docker build)
| Endpoint | Purpose |
|---|---|
| `GET /health` | status + model load time (503 if model not loaded) |
| `GET /version` | API and model versions |
| `POST /predict` | `{"text": "..."}` or `{"texts": ["...", "..."]}` (max 500); Pydantic-validated, 422 on bad input |
| `GET /metrics` | number of calls, reviews scored, errors, average latency |

```bash
curl -s https://<api-fqdn>/predict -H "Content-Type: application/json" -d '{"text":"Great battery life, love it"}'
# {"model_version":"1.0.0","count":1,"predictions":[{"label":"positive","confidence":0.9981}],"duration_ms":1.397}
```
Docker: multi-stage `python:3.12-slim`, non-root uid 10001, `HEALTHCHECK`, 1 uvicorn worker. Run
`docker build -f api/Dockerfile -t sentiment-api:1.0.0 .` from the repo root. Runtime dependencies measure ≈ 185 MB after
stripping tests/bytecode (+ ≈ 130 MB base image) → **estimated** 300–350 MB; CI fails the build if the image exceeds 500 MB.
OpenTelemetry: `azure-monitor-opentelemetry` is activated when `APPLICATIONINSIGHTS_CONNECTION_STRING` is set; custom metrics
`inferences_total`, `inference_latency_ms`, `inference_errors_total`.

## Pipeline details (🟡 needs Azure)
* **dispatcher** (Event Grid trigger, filtered on `BlobCreated` + `/containers/input/`): validates extension (`.csv`), size
  (≤ 1 MB) and schema (header `text` or `review`, UTF-8, ≤ 500 rows). Invalid → copied to `rejected/` with the reason (blob
  metadata + `<name>.reason.json`) and recorded as `rejected`. Valid → queue message.
* **worker** (queue trigger): idempotency key = SHA-256(blob name + ETag) used as the Cosmos `id` (checked first, then upserted);
  one reused `requests.Session`, timeout (5 s connect / 30 s read); writes `output/<file>.<id8>.json` and one Cosmos document
  per file (counts, dominant prediction, mean confidence, model version, durations).
* **Retries**: `maxDequeueCount = 5` in `host.json`; the 6th delivery is moved by the host to `inference-requests-poison`.
  On the 5th failed attempt the worker also records a `failed` document so the dashboard shows it.
  *Failure scenario to demo*: `az functionapp config appsettings set ... API_URL=https://invalid.example`, upload a valid CSV,
  watch 5 attempts, then the poison queue; restore `API_URL`.
* **recent** (`GET /api/recent`): last 20 documents; CORS limited to the dashboard origin (platform CORS + origin check in code).
* **Dashboard** (`web/`): KPIs, distribution doughnut, per-file stacked history, recent-files table with status and confidence,
  last-refresh time, 30 s auto-refresh, proper empty and error states. No data is invented.

Example Event Grid event (BlobCreated):
```json
{"topic":"/subscriptions/<sub>/resourceGroups/rg-projet-<team>/providers/Microsoft.Storage/storageAccounts/st<team>pipe",
 "subject":"/blobServices/default/containers/input/blobs/reviews.csv","eventType":"Microsoft.Storage.BlobCreated",
 "id":"<guid>","eventTime":"2026-12-10T10:00:00Z","dataVersion":"",
 "data":{"api":"PutBlob","contentType":"text/csv","contentLength":2048,"blobType":"BlockBlob","eTag":"0x8DE0000000000",
         "url":"https://st<team>pipe.blob.core.windows.net/input/reviews.csv"}}
```
Example queue message (`inference-requests`):
```json
{"id":"b1c1…32 hex…","blobName":"reviews.csv","etag":"0x8DE0000000000","size":2048,"timestamp":"2026-12-10T10:00:02+00:00"}
```

## Run locally (Windows, Python 3.12) — ✅ commands used to produce the results above
```powershell
py -3.12 -m venv venv ; .\venv\Scripts\Activate.ps1
pip install -r requirements.txt
python model\preprocess.py ; python model\train.py        # reproduce data + model
ruff check . ; python -m pytest                           # 32 tests
cd api ; uvicorn main:app --port 8000                     # then: curl http://localhost:8000/health
```
Dashboard locally: copy `web/config.example.js` to `web/config.js`, set `RECENT_URL`, run `python -m http.server 8080 -d web`.
Functions locally: Azure Functions Core Tools + Azurite, copy `functions/local.settings.json.example` (never commit the real one).

## Deploy to Azure (you run every command; nothing is automatic) — see [infra/README.md](infra/README.md)
1. Create the Azure for Students account, verify it. 2. `infra\discover-region.ps1`. 3. Push to GitHub; CI publishes the image
(make the GHCR package public). 4. `infra\deploy.ps1`. 5. `infra\setup-identity.ps1`; add the 3 secrets + `TEAM` variable.
6. Run the *Deploy* workflow (approve the `production` environment). 7. `infra\post-deploy.ps1`. 8. Upload a CSV to `input/`.

**Region choice and justification**: 📸 *to fill after running `discover-region.ps1`* (region present in both the policy list
and the Flex Consumption list; Cosmos DB created first to validate capacity).

## KQL queries
Three queries with documentation in [docs/kql-queries.md](docs/kql-queries.md): inferences per hour, 5 slowest files, HTTP-code/error
distribution. 📸 Screenshots of their results: *to collect after deployment*.

## Azure for Students restrictions and how this repo handles them
| Restriction | Handling in this project |
|---|---|
| Imposed regions | single region from the policy list ∩ Flex list; `discover-region.ps1` |
| No Entra ID admin rights | user-assigned managed identity + federated credential; `--assignee-object-id` everywhere |
| ACR Tasks unavailable | image built in GitHub Actions → GHCR |
| Static Web Apps region | dashboard in Blob `$web` |
| 1 Container Apps environment | one environment, one API app |
| Plan creation throttled (429) | retry once, then next allowed region (record in time log) |
| Cosmos capacity / EUAP-only portal | created with CLI first; fallback Table Storage (documented, not implemented) |
| Contributor cannot assign roles | roles assigned once by owner in `setup-identity.ps1` |
| GitHub environments on private repos | public repo + `production` environment, or branch-subject alternative (infra/README.md) |
| Credit shared with other courses | $25 budget, alerts 20/50/80 %, tags, cleanup script |

Which of these you actually hit: 📸 *to fill from your own experience* (the assignment asks for the restrictions *encountered*).

## Known limitations
Docker build, all Azure scripts, Functions runtime behaviour, OpenTelemetry export and the CI workflows were **not executed** in the
authoring environment. Fallback to Table Storage is documented only. Dashboard layout was logic-tested (jsdom) but not viewed in a browser.
Model: `scikit-learn==1.9.1` must match between training and the API image (pinned).
