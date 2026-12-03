# AI Sentiment Analysis Pipeline

**Event-driven machine learning on Azure: upload a CSV of customer reviews, have it validated, queued, scored by a containerised ML API, stored and displayed in a dashboard.**

ECE Paris, module *Distributed Systems and AI* (Artificial Intelligence group), capstone project 2026-2027.

![Dashboard overview](docs/screenshots/01-dashboard-overview.png)

## Team

| # | Member |
|---|---|
| 1 | Bhungani Kenil Shaileshbhai |
| 2 | Venil Virani |
| 3 | Dhruv Virani |

## Status at a glance

This repository is prepared for **local demonstration and GitHub submission**. Nothing has been deployed to Azure and no Azure resource exists for this project.

| Area | Status |
|---|---|
| ML training, evaluation, versioned model | Verified locally (`model/train.py`, `model/evaluation_report.json`) |
| FastAPI inference API | Verified locally (automated tests and a live run) |
| Dashboard (prediction, model metrics, API health) | Verified locally (this repository) |
| Azure Functions logic (dispatcher, worker, recent) | Unit-tested locally; the Functions runtime was not executed |
| Docker image, Azure scripts, GitHub workflows | Written, not executed in the authoring environment |
| Blob Storage, Event Grid, Queue, Cosmos DB, Container Apps, Application Insights | Not deployed |

Full detail: [docs/requirements-checklist.md](docs/requirements-checklist.md).

## Objectives

1. Decouple upload detection from processing with a queue, automatic retries and a poison queue.
2. Serve a lightweight, versioned scikit-learn model through a REST API (CPU only, no VM, no GPU).
3. Store results in a NoSQL database and expose them to a static dashboard.
4. Make the system observable (OpenTelemetry, custom metrics, KQL) and deployable from GitHub Actions without stored secrets (OIDC).
5. Stay within an Azure for Students budget ($25 maximum, target under $5).

## Key features

- **Sentiment API**: `POST /predict` accepts one review or a batch of up to 500; Pydantic validation; `GET /health`, `/version`, `/metrics`.
- **Dashboard**: live API health and metrics, single and batch prediction, model evaluation read from the real report, pipeline status with explicit "not deployed" states, architecture diagram, team section.
- **Event-driven pipeline (code)**: dispatcher validates type, size and schema; worker is idempotent (blob name and ETag); five delivery attempts then poison queue.
- **Observability (code)**: OpenTelemetry counters and histogram in the API and the worker, exported to Application Insights when a connection string is present.
- **CI/CD (workflows)**: ruff and pytest on every push, image build to GHCR, OIDC deployment.

## Technology stack

Python 3.12, scikit-learn, pandas, FastAPI, Pydantic, Uvicorn, Docker, Azure Functions (v2 Python model), Azure Blob Storage, Event Grid, Storage Queue, Cosmos DB, Azure Container Apps, Application Insights / OpenTelemetry, GitHub Actions, HTML/CSS/JavaScript with Chart.js and Font Awesome (CDN) for the dashboard.

## Architecture

![Architecture](docs/assets/architecture.svg)

```mermaid
flowchart LR
  U[User] -->|1 upload CSV| B[(Blob input/)]
  B -->|2 BlobCreated| EG[Event Grid system topic]
  EG --> D[Function: dispatcher]
  D -->|invalid| R[(Blob rejected/ + reason)]
  D -->|valid: JSON msg| Q[[Queue inference-requests]]
  Q -->|3| W[Function: worker]
  Q -. 5 failed attempts .-> P[[inference-requests-poison]]
  W -->|4 HTTPS /predict| API[Container Apps: FastAPI + model-1.0.0]
  W -->|5| O[(Blob output/ JSON)]
  W -->|6 upsert| C[(Cosmos DB: pipeline/inferences)]
  DASH[Static dashboard in Blob $web] -->|every 30 s| RC[Function: recent GET /api/recent]
  RC --> C
```

Details and the implemented / tested / not-deployed status of each component: [docs/architecture.md](docs/architecture.md).

## Project structure

```
AI-Sentiment-Pipeline/
  api/            FastAPI app, schemas, Dockerfile, tests
  model/          preprocess.py, train.py, predict.py, model-1.0.0.joblib, evaluation_report.json
  functions/      function_app.py (dispatcher, worker, recent), pipeline_logic.py, tests
  web/            dashboard (index.html, style.css, app.js, config.js, data/evaluation_report.json)
  data/           raw UCI files and processed train/test CSVs
  infra/          PowerShell scripts for Azure (not run)
  docs/           documentation, screenshots, architecture diagram
  .github/workflows/  ci.yml, deploy.yml
```

## Machine learning methodology

- **Dataset**: UCI *Sentiment Labelled Sentences* (Amazon, IMDb, Yelp; Kotzias et al., KDD 2015), 3 x 1,000 sentences, labelled positive (1) or negative (0). Licence stated on the UCI page as CC BY 4.0; verify before citing.
- **Preprocessing** (`model/preprocess.py`): lower-casing, removal of HTML tags and URLs, removal of characters other than letters, digits, spaces and apostrophes, whitespace normalisation, duplicate removal. 3,000 rows become **2,972** (1,486 positive, 1,486 negative).
- **Split**: stratified 80/20 with seed 42, giving **2,377 training and 595 test** rows.
- **Features and models**: TF-IDF (sublinear term frequency) with Logistic Regression or Multinomial Naive Bayes; hyper-parameters chosen by 5-fold cross-validated F1 on the training set only. A majority-class baseline is reported for reference.
- **Selection**: highest cross-validated F1, which selected Logistic Regression (C = 10, unigrams). The test set is used once.

### Evaluation metrics (test set, n = 595)

| Model | Accuracy | Precision | Recall | F1 | CV F1 (train) |
|---|---|---|---|---|---|
| Majority-class baseline | 0.4992 | 0.4992 | 1.0000 | 0.6659 | n/a |
| Multinomial Naive Bayes | 0.8185 | 0.8203 | 0.8148 | 0.8176 | 0.8202 |
| **Logistic Regression (selected)** | **0.8437** | **0.8377** | **0.8519** | **0.8447** | 0.8253 |

Confusion matrix of the selected model (rows = true negative / positive, columns = predicted negative / positive): `[[249, 49], [44, 253]]`.
Artefact `model/model-1.0.0.joblib` is 0.068 MB; single-review CPU inference averages 0.52 ms (p95 0.66 ms). Source: `model/evaluation_report.json`. See [docs/machine-learning.md](docs/machine-learning.md).

![Model performance](docs/screenshots/04-model-performance.png)

## Screenshots

| | |
|---|---|
| ![Prediction interface](docs/screenshots/02-prediction-interface.png) | ![Prediction result](docs/screenshots/03-prediction-result.png) |
| ![Pipeline status](docs/screenshots/05-pipeline-status.png) | ![Project team](docs/screenshots/07-project-team.png) |

All screenshots were captured from the running application against the local API. The Azure pipeline feed shows "Not configured" because no Azure deployment exists.

## Local installation

Requirements: Python 3.12 (3.13 also ran the tests), pip.

```bash
python -m venv venv
source venv/bin/activate            # Windows: .\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Optional: reproduce the data and the model (the repository already contains both).

```bash
python model/preprocess.py
python model/train.py
```

## Environment configuration

| Variable | Component | Default | Purpose |
|---|---|---|---|
| `MODEL_VERSION` | API | `1.0.0` | selects `model/model-<version>.joblib` |
| `MODEL_PATH` | API | derived | explicit model path |
| `API_VERSION` | API | `api/VERSION` | reported by `/version` |
| `CORS_ALLOWED_ORIGINS` | API | unset (CORS off) | comma-separated browser origins allowed to call the API |
| `APPLICATIONINSIGHTS_CONNECTION_STRING` | API, Functions | unset | enables Azure Monitor export |
| `API_URL`, `COSMOS_ENDPOINT`, `AzureWebJobsStorage__accountName`, `ALLOWED_ORIGIN`, `MAX_FILE_BYTES`, `MAX_ROWS` | Functions | see `functions/local.settings.json.example` | Azure pipeline settings (not needed for the local demo) |

`web/config.js` holds `API_URL` (default `http://localhost:8000`), `RECENT_URL` (empty locally) and `REFRESH_SECONDS`. It contains no secrets.

## Run the application (local demo, no Azure needed)

Terminal 1, the API (allow the dashboard origin):

```bash
cd api
CORS_ALLOWED_ORIGINS=http://localhost:8080 uvicorn main:app --port 8000
# PowerShell: $env:CORS_ALLOWED_ORIGINS="http://localhost:8080"; uvicorn main:app --port 8000
```

Terminal 2, the dashboard:

```bash
python -m http.server 8080 -d web
```

Open http://localhost:8080. The dashboard shows live API status, lets you score reviews, and shows the model evaluation. The pipeline section reports "Not configured" until an Azure deployment provides `RECENT_URL`.

## API endpoints

| Endpoint | Purpose |
|---|---|
| `GET /health` | status and model load time; 503 if the model is not loaded |
| `GET /version` | API and model versions |
| `POST /predict` | `{"text": "..."}` or `{"texts": [...]}` (max 500); 422 on invalid input |
| `GET /metrics` | calls, reviews scored, errors, average latency, uptime |

```bash
curl -s http://localhost:8000/predict -H "Content-Type: application/json" -d '{"text":"Great battery life, love it"}'
# {"model_version":"1.0.0","count":1,"predictions":[{"label":"positive","confidence":0.9981}],"duration_ms":1.2}
```

Full reference: [docs/api-documentation.md](docs/api-documentation.md).

## Pipeline details (requires Azure)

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

More: [docs/architecture.md](docs/architecture.md), [docs/deployment-guide.md](docs/deployment-guide.md).

## Testing

```bash
ruff check .
python -m pytest
```

Results and scope: [docs/testing.md](docs/testing.md).

## Azure for Students restrictions and how this repository handles them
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

Which of these you actually hit: [TO FILL] *to fill from your own experience* (the assignment asks for the restrictions *encountered*).

## Documentation

| Document | Content |
|---|---|
| [architecture.md](docs/architecture.md) | components, status, identity, failure modes |
| [technical-documentation.md](docs/technical-documentation.md) | code walkthrough |
| [api-documentation.md](docs/api-documentation.md) | endpoints, schemas, errors |
| [machine-learning.md](docs/machine-learning.md) | data, training, metrics, limits |
| [user-guide.md](docs/user-guide.md) | using the dashboard |
| [testing.md](docs/testing.md) | what was run and what was not |
| [security.md](docs/security.md) | controls and gaps |
| [cost-report.md](docs/cost-report.md) | estimate and evidence template |
| [time-log.md](docs/time-log.md) | template to complete |
| [kql-queries.md](docs/kql-queries.md) | monitoring queries (examples, untested) |
| [deployment-guide.md](docs/deployment-guide.md) | Azure deployment steps |
| [demo-script.md](docs/demo-script.md), [oral-defence.md](docs/oral-defence.md) | presentation material |
| [requirements-checklist.md](docs/requirements-checklist.md) | assignment requirements vs status |
| [evidence-checklist.md](docs/evidence-checklist.md) | evidence the team must collect |

## Known limitations

- No Azure deployment was made; the Docker build, Azure scripts, Functions runtime, OpenTelemetry export and the GitHub workflows were **not executed** in the authoring environment.
- Accuracy is about 84 % on short sentences from three domains; it is suitable for demonstrating the pipeline, not a production claim.
- Prediction history in the dashboard lives in the browser tab only; the API stores nothing.
- `GET /api/recent` is anonymous by assignment design and returns metadata only.
- Fallback to Table Storage is documented, not implemented.
- Cost report, time log and Azure evidence are templates until the team completes them.

## Future improvements

Authenticated `/api/recent`, Bicep infrastructure as code, staging environment, load test, richer model with drift monitoring, Table Storage fallback implementation.

## University project context

Capstone project of the module *Distributed Systems and AI*, ECE Paris, 2026-2027, specified in `PROJECT.pdf` (Dr. BENNAI Soufia, November 2026). Marking criteria and mapping: [docs/requirements-checklist.md](docs/requirements-checklist.md).

## Contributors

Bhungani Kenil Shaileshbhai, Venil Virani, Dhruv Virani.

## Licence

MIT, see [LICENSE](LICENSE).
