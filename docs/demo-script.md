# Demo script (five minutes)

Team: Bhungani Kenil Shaileshbhai, Venil Virani, Dhruv Virani.

Two versions are provided. **A (local) is what the repository can demonstrate today.** B (Azure) applies only after a real deployment. No demo has been recorded by this repository; record your own and keep it within 5:00.

## Preparation (local demo)

1. `python -m pytest` finished green beforehand.
2. Terminal 1: `cd api` then `CORS_ALLOWED_ORIGINS=http://localhost:8080 uvicorn main:app --port 8000`.
3. Terminal 2: `python -m http.server 8080 -d web`, then open http://localhost:8080.
4. Have two reviews ready, one clearly positive and one clearly negative, and one batch of three lines.

## A. Local demo

| Time | Show | Key points (each member presents a part) |
|---|---|---|
| 0:00 to 0:30 | Overview and README architecture diagram | goal; the event-driven design; what runs locally and what needs Azure (the status pills say so) |
| 0:30 to 1:15 | Overview statistics | model v1.0.0, test F1 0.845 and accuracy 84.4 % from the real report; live API counters |
| 1:15 to 2:30 | Predict: positive example, then negative example, then a batch | the result is the unmodified API response; confidence and inference time; session history |
| 2:30 to 3:00 | Stop the API, press Refresh | pill turns to *API offline*; clear error message; restart the API |
| 3:00 to 3:45 | Model performance | baseline accuracy 0.499 versus 0.844; confusion matrix 249 / 49 / 44 / 253; selection by cross-validation |
| 3:45 to 4:30 | Pipeline status and Architecture | dispatcher validation, queue, idempotent worker, poison queue; stages marked Unit-tested or Not deployed; show `python -m pytest` result |
| 4:30 to 5:00 | About and team | the three team members; limitations stated honestly |

## B. Azure demo (only after a real deployment)

CI green and the Deploy workflow with approval; upload a valid CSV and watch the dashboard feed update; upload an invalid CSV and show `rejected/`; poison scenario with an invalid `API_URL`; Application Insights metrics, the three KQL queries and the fired alert; Container Apps replicas back at zero; Cost Management filtered on `projet=dscc`. Each item needs live evidence that must be collected by the team.
