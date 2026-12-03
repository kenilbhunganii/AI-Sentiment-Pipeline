# Requirements checklist

Source: `PROJECT.pdf` (ECE Paris, Distributed Systems and AI, Capstone 2026-2027). Team: Bhungani Kenil Shaileshbhai, Venil Virani, Dhruv Virani.

Status values: **Done** (verified in this repository), **Code only** (written, tested at logic level or not run), **Needs Azure** (cannot be shown without a deployment), **Template** (team must fill), **Not done**.

## Core requirements (marking scheme, 20 points)

| Area (points) | Requirement | Status | Where / note |
|---|---|---|---|
| ML model and API (4) | open dataset, 50 MB at most, licence cited | Done | `data/raw/` (under 1 MB); licence as stated by UCI, to verify |
| | reproducible training, pinned requirements, fixed seed, separate test set | Done | `model/train.py`, seed 42, `model/requirements.txt` |
| | two metrics compared with a naive baseline | Done | accuracy, precision, recall, F1 versus majority baseline |
| | model with semantic version, under 100 MB, under 1 s on CPU | Done | `model-1.0.0.joblib` 0.068 MB, mean 0.52 ms |
| | FastAPI `/health`, `/version`, `/predict`, `/metrics` | Done | `api/main.py` |
| | at least 3 pytest tests (success, invalid input 422, missing body) | Done | 18 API tests |
| | multi-stage Dockerfile, non-root, health check, image under 500 MB | Code only | `api/Dockerfile`; build not run, size estimated in the old README |
| | image published to GHCR, tagged with version and SHA | Code only | `ci.yml`, not executed |
| | Container Apps 0.25 vCPU / 0.5 GiB, 0 to 2 replicas, probes | Needs Azure | `infra/deploy.ps1`, `infra/containerapp.template.yaml` |
| | Azure Monitor OpenTelemetry | Code only | enabled by connection string |
| Event-driven pipeline (4) | Function App with dispatcher, worker, recent | Code only | `functions/function_app.py`; registration tested |
| | Event Grid subscription filtered on BlobCreated and `input/` | Needs Azure | `infra/post-deploy.ps1` |
| | dispatcher validates extension, size, schema; rejects to `rejected/` | Code only | logic unit-tested |
| | idempotent worker, timeout, reused HTTP client, writes to `output/` and database | Code only | id tests in `test_logic.py` |
| | `maxDequeueCount = 5` and poison queue; failure scenario documented | Code only | `host.json`, README scenario |
| | no secret in the repository | Done | scan result in `testing.md` |
| Persistence and dashboard (2) | Cosmos DB Free Tier, `pipeline` / `inferences`, `/fileName` key | Needs Azure | `infra/deploy.ps1` |
| | `GET /api/recent` last 20, CORS restricted | Code only | `recent`, tested for CORS and 503 |
| | static HTML/JS with table and a Chart.js chart, 30 s refresh | Done | `web/`, verified locally; feed shows "Not configured" without Azure |
| Observability (3) | Log Analytics (0.2 GB/day) and Application Insights | Needs Azure | `infra/deploy.ps1` |
| | 2 custom metrics | Code only | `inferences_total`, `inference_latency_ms`, plus worker metrics |
| | 1 alert, fired at least once | Needs Azure | `infra/post-deploy.ps1` |
| | 3 KQL queries with screenshots | Template | queries in `kql-queries.md`, untested, no screenshots |
| CI/CD and security (3) | `ci.yml`: ruff, pytest, image to GHCR | Code only | ruff and pytest run locally, workflow not run |
| | `deploy.yml`: OIDC login, Container Apps update, Function deploy | Code only | not run |
| | secrets limited to identifiers; production environment with reviewer | Needs Azure / GitHub | `infra/setup-identity.ps1`, `infra/README.md` |
| Costs and compliance (2) | region justified, tags, budget and alerts | Needs Azure | region section in README is a placeholder |
| | cost report with actual cost and proof of deletion | Template | `cost-report.md`; no actual costs exist |
| Documentation, demo, defence (2) | complete README, time log | Done / Template | README complete; `time-log.md` is a template |
| | 5-minute demo video | Not done | script in `demo-script.md`; recording is up to the team |
| | oral defence with each member | Not done | outline in `oral-defence.md` |

## Deliverables

| ID | Deliverable | Status |
|---|---|---|
| D1 | repository layout (`model/`, `api/`, `functions/`, `web/`, workflows, `infra/`, `docs/`) | Done |
| D2 | README: diagram, dataset and metrics, deployment steps, curl example, Event Grid and queue examples | Done |
| D2 | README: region justification, KQL screenshots, restrictions actually encountered | Template |
| D3 | cost report | Template |
| D4 | time log | Template |
| D5 | demo video | Not done |
| D6 | oral defence | Not done |

## Bonus modules (not attempted)

A/B testing, load test, Infrastructure as Code (Bicep), staging environment, API Management, generative AI summary, AutoML: none implemented.

## Penalty watch

Secrets in the repository: none found. Budget: nothing deployed, nothing spent. Resources after the defence: none exist.

## Evidence still required from the team

See [evidence-checklist.md](evidence-checklist.md).
