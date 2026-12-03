# Technical documentation

Team: Bhungani Kenil Shaileshbhai, Venil Virani, Dhruv Virani.

## Repository components

| Path | Responsibility |
|---|---|
| `model/preprocess.py` | loads the three raw UCI files, cleans text, removes duplicates, writes `data/processed/{all_reviews,train,test}.csv` (stratified 80/20, seed 42) |
| `model/train.py` | trains TF-IDF + Logistic Regression and Multinomial NB with `GridSearchCV` (5-fold, F1) on the training set, compares them with a majority baseline, exports `model-1.0.0.joblib`, verifies the artefact reloads identically, writes `evaluation_report.json` |
| `model/predict.py` | command-line helper reusing the training-time `clean_text` |
| `api/main.py` | FastAPI app: lifespan model loading and warm-up, endpoints, validation error handler, in-process counters, OpenTelemetry instruments, optional CORS |
| `api/schemas.py` | Pydantic request and response models |
| `functions/pipeline_logic.py` | pure functions: subject parsing, upload validation, CSV parsing, idempotency key, queue message, Cosmos documents |
| `functions/function_app.py` | Azure Functions v2 app with `dispatcher`, `worker`, `recent`; lazily created and reused Azure clients |
| `web/` | static dashboard |
| `infra/` | PowerShell wrappers around the Azure CLI |

## Key design decisions

- **One model artefact, versioned by file name** (`model-<MODEL_VERSION>.joblib`); `MODEL_VERSION` is reported by `/version` and every prediction.
- **Cleaning parity**: `api/main.py::clean_text` must equal `model/preprocess.py::clean_text`; a test enforces it.
- **Model loaded once** in the application lifespan and warmed up, so the first request is not slow. `/health` returns 503 until it is loaded.
- **One uvicorn worker** per container because the target is 0.25 vCPU / 0.5 GiB; scaling is by replicas.
- **Pure logic separated from the Azure SDK** (`pipeline_logic.py`), which allows unit tests without Azure.
- **No secrets**: identity-based connections for Azure services; only the Application Insights connection string is secret-like and is injected at deploy time.

## Dashboard (`web/`)

- Plain HTML, CSS and JavaScript; Chart.js (jsDelivr), Inter (Google Fonts) and Font Awesome 6.5.1 (cdnjs) are loaded from CDNs. Nothing is installed or bundled.
- Data sources: API endpoints (`API_URL`), `web/data/evaluation_report.json` (identical copy of `model/evaluation_report.json`, checked by a test) and optionally `RECENT_URL`.
- All dynamic values are inserted with `textContent`; no `innerHTML` is used.
- Design system: solid colours only, defined as CSS custom properties in `style.css`.
- `deploy.yml` copies `web/data/` to the `$web` container together with the page.

## Changes made to existing code

| File | Change | Reason |
|---|---|---|
| `api/main.py` | optional `CORSMiddleware`, enabled only when `CORS_ALLOWED_ORIGINS` is set | a browser dashboard on another origin cannot call the API otherwise; default behaviour is unchanged |
| `api/tests/test_api.py` | two CORS tests | cover the change |
| `api/tests/test_web_assets.py` | new: report copy identical, no gradient or emoji in the dashboard | guard design rules and data integrity |
| `.github/workflows/deploy.yml` | one line copies `web/data` into the published folder | the model section reads this file |
| `.gitignore` | `web/config.js` no longer ignored | it now ships a local default without secrets; the deploy workflow overwrites the published copy |
| `LICENSE` | copyright holder lists the three team members | attribution |
| `web/*`, `README.md`, `docs/*` | redesigned or rewritten | project brief |

Training logic, the model file, endpoint names, request and response formats, Function logic, queue configuration and infrastructure scripts were not modified.
