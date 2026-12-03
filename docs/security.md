# Security

## Controls present in the code

| Area | Control | Where |
|---|---|---|
| Input validation | Pydantic limits (5,000 characters, 500 items), unknown fields rejected, blank text rejected, generic 500 message without internals | `api/schemas.py`, `api/main.py` |
| Upload validation | extension, size and schema checks before queueing; files over limits are rejected | `functions/pipeline_logic.py` |
| Container | non-root user (uid 10001), slim base image, build tools not in the final image, only required files copied (`.dockerignore`), health check | `api/Dockerfile` |
| Secrets | none in the repository; `.gitignore` excludes `local.settings.json`, `.env`, keys; Azure access uses managed identities and OIDC | `.gitignore`, `docs/architecture.md` |
| CORS | disabled in the API unless `CORS_ALLOWED_ORIGINS` is set; the Function restricts CORS to the dashboard origin | `api/main.py`, `functions/function_app.py` |
| Dashboard | every dynamic value is inserted with `textContent`, so file names or review text cannot inject HTML | `web/app.js` |
| Data exposure | `/api/recent` returns metadata only, never review text | `functions/function_app.py` |
| Least privilege | the GitHub identity is Contributor on one resource group; role assignments are made once by the subscription owner | `infra/setup-identity.ps1` |
| Retries | bounded retries and a poison queue avoid endless loops | `functions/host.json` |

## Known gaps

- `/predict` and `/api/recent` are unauthenticated (the assignment specifies an anonymous read-only dashboard endpoint). Production use would need authentication and rate limiting.
- The Event Grid, identity and role configuration were not executed, so they are untested.
- Third-party CDN assets (Chart.js, Inter, Font Awesome) are loaded without Subresource Integrity attributes.
- No dependency vulnerability scan was run.

## Repository secret check

A scan of the project files for key, token, password and connection-string patterns was run before packaging; its result is recorded in [testing.md](testing.md).
