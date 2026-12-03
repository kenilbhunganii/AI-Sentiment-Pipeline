# User guide

## Start the demo

```bash
cd api
CORS_ALLOWED_ORIGINS=http://localhost:8080 uvicorn main:app --port 8000
# second terminal, from the repository root
python -m http.server 8080 -d web
```

Open http://localhost:8080.

## Navigation

| Section | What it shows |
|---|---|
| Overview | status of the API, model and Azure feed; model version, test F1 and accuracy, CPU latency; live API counters |
| Predict | review input, prediction result, session history |
| Model performance | comparison table, metric bars, confusion matrix, dataset and artefact facts |
| Pipeline status | the nine pipeline stages and whether each is running, unit-tested or not deployed; recent processing feed when connected to Azure |
| Architecture | data-flow diagram |
| About and team | project information and the project team |

The status pill in the top bar reads *API online*, *API offline* or *API not configured*. **Refresh** re-checks the API and the pipeline feed; the API is also checked every 15 seconds.

## Score a review

1. Open **Predict**. Type or paste a review, or press an example chip (Positive, Negative, Mixed).
2. Press **Analyze sentiment** (or Ctrl + Enter).
3. The result panel shows the predicted sentiment, the confidence, the model version and the inference time reported by the API.

**Batch mode**: switch to *Batch*, enter one review per line (up to 500) and analyze. The panel shows totals and one row per review.

Each result is added to **Prediction history**, kept in the browser tab only (cleared by *Clear history* or when the tab is closed).

## Messages

| Message | Meaning |
|---|---|
| "Enter a review first." | the input is empty |
| "Could not reach the ML API ..." | the API is not running, or its CORS setting does not include this page's origin |
| "The API rejected the input ..." | validation error (422), for example text longer than 5,000 characters |
| "Not configured" (Azure feed) | no `RECENT_URL` in `web/config.js`; expected for the local demo |
| Report banner under Model performance | `data/evaluation_report.json` could not be loaded; serve the folder over HTTP |

## Azure feed

After an Azure deployment, the pipeline section lists processed, rejected and failed files from `GET /api/recent`, with sentiment totals and charts, refreshed every 30 seconds. Until then it says so explicitly.
