# Demo video script (D5) — 5 minutes maximum

Record at 1080p, one take per block, trim to ≤ 5:00. Prepare before recording: a valid `reviews_demo.csv` (`text` column, ~20 real
sentences), an invalid `bad_schema.csv` (header `comment`), and the failure scenario ready (see README).

| Time | Show | Say (key points) |
|---|---|---|
| 0:00–0:20 | README architecture diagram | goal, the 8 components in one sentence |
| 0:20–1:00 | GitHub: commit to `main` → CI green (ruff, pytest, image to GHCR) → Deploy workflow, approve `production` | OIDC, managed identity, no secrets; then `curl <api>/version` shows the new build |
| 1:00–2:00 | Upload `reviews_demo.csv` to `input/` (portal or `az storage blob upload`) | event → dispatcher → queue → worker → API; open dashboard: new row + charts update (≤ 1 min), `output/` JSON |
| 2:00–2:30 | Upload `bad_schema.csv` | lands in `rejected/` with `.reason.json`; shown as *rejected* in dashboard |
| 2:30–3:30 | Poison scenario: set invalid `API_URL`, upload valid file, show retries in logs, message in `inference-requests-poison`; restore setting | maxDequeueCount 5, at-least-once delivery, DLQ |
| 3:30–4:20 | Application Insights: custom metrics, the 3 KQL queries, alert fired + e-mail | observability story |
| 4:20–4:45 | Container Apps replica count back to 0 after idle | scale to zero, cost |
| 4:45–5:00 | Cost Management filtered on `projet=dscc` | budget $25, alerts, cleanup plan |

📸 Everything above is live evidence — none is pre-recorded by this repository.
