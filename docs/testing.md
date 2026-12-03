# Testing report

Team: Bhungani Kenil Shaileshbhai, Venil Virani, Dhruv Virani.

Every result below was produced by running the command or script in the authoring environment (Linux, Python 3.13.18 with the pinned dependency versions of scikit-learn 1.9.1 and joblib 1.6.0; the project targets Python 3.12). Items not run are listed separately.

## Automated tests (`python -m pytest`)

Result: **36 passed**.

| File | Tests | Covers |
|---|---|---|
| `api/tests/test_api.py` | 18 | successful, negative and batch predictions; 8 invalid payloads and a missing and a malformed body (422); `/health`, `/version`, `/metrics`; cleaning parity with `model/preprocess.py`; CORS off by default and on when `CORS_ALLOWED_ORIGINS` is set |
| `api/tests/test_web_assets.py` | 2 | dashboard report copy identical to `model/evaluation_report.json`; no gradient and no emoji in the dashboard files |
| `functions/tests/test_logic.py` | 12 | CSV parsing and rejection cases, upload validation, subject parsing, idempotency key, queue message, result document |
| `functions/tests/test_function_app.py` | 4 | three functions registered, CORS origin check, preflight, 503 when the database is down |

`ruff check .`: all checks passed. `node --check web/app.js`: syntax valid.

## Live local checks

| Check | Result |
|---|---|
| Start the API with `CORS_ALLOWED_ORIGINS=http://localhost:8080` | model loaded in about 1.2 s |
| `GET /health`, `GET /version` | 200 with the documented bodies |
| `POST /predict` with `{"text":"Great battery life, love it"}` | positive, confidence 0.9981 |
| `POST /predict` with a blank text | HTTP 422 |
| `GET /health` with `Origin: http://localhost:8080` | `access-control-allow-origin` header returned |

## Dashboard checks (headless Chromium, Playwright)

| Check | Result |
|---|---|
| Page load at 1440 px | no console errors, no page errors, no failed requests |
| Single prediction through the form | the API result (label, confidence, version, time) is displayed |
| Batch prediction (3 lines) | totals and per-review rows displayed |
| Empty input | message "Enter a review first." |
| API unreachable (`API_URL` pointing at a closed port) | pill "API offline" and an actionable error message |
| Prediction history | entries added and counted in the session split |
| Pipeline feed with `RECENT_URL` unset | state "Not configured" |
| Pipeline feed against a **mocked** `/api/recent` response | table and totals rendered (this proves the rendering code only; the mock data was never shown in a screenshot) |
| Horizontal overflow at 390, 768 and 1024 px | none (page width equals viewport width) |
| Mobile layout at 390 px | navigation collapses into a menu; reviewed visually |

Limitation: the sandbox cannot reach the public CDNs. For the browser checks and screenshots, the same Font Awesome 6.5.1, Inter and Chart.js files were supplied from npm copies through request interception, so the page's official CDN URLs were requested but not actually fetched from the CDNs. Verify once on a machine with internet access.

## Repository checks

| Check | Result |
|---|---|
| Secret scan (patterns for account keys, SAS tokens, passwords, API keys, private keys, connection strings) | only match: `${{ secrets.GITHUB_TOKEN }}` reference in `ci.yml`, which is not a secret value |
| Markdown links in `README.md` and `docs/*.md` | all relative targets exist (checked by script) |
| Dashboard asset references (`style.css`, `app.js`, `config.js`) | all present |
| Gradients and emoji in dashboard files | none (also enforced by a test) |

## Not run

- Docker image build, image size and `HEALTHCHECK` (no Docker daemon available).
- Azure Functions runtime, Event Grid trigger, queue trigger, Azurite.
- All PowerShell scripts in `infra/`; the GitHub Actions workflows (including the one-line change to `deploy.yml`).
- OpenTelemetry export to Application Insights, KQL queries, alerts.
- Any Azure resource, cost or deletion evidence.
- A real-browser run against the real CDNs, and Safari or Firefox rendering.
