// Copy to config.js (git-ignored). All keys are optional.
window.DASHBOARD_CONFIG = {
  // ML API base URL. Defaults to http://localhost:8000 when the page is opened from localhost.
  // The API must allow this page's origin: set CORS_ALLOWED_ORIGINS (e.g. http://localhost:8080) when starting it.
  API_URL: "http://localhost:8000",
  // Azure Function App /api/recent endpoint. Leave empty (or remove) for the local demo: the pipeline section then shows "Not configured".
  RECENT_URL: "",
  REFRESH_SECONDS: 30
};
