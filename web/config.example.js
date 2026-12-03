// Copy to config.js (git-ignored) or let infra/deploy.ps1 / deploy.yml generate it.
window.DASHBOARD_CONFIG = {
  RECENT_URL: "https://<func-TEAM>.azurewebsites.net/api/recent",
  REFRESH_SECONDS: 30
};
