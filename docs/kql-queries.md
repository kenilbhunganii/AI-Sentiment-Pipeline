# KQL queries (Application Insights, Logs)

Team: Bhungani Kenil Shaileshbhai, Venil Virani, Dhruv Virani.

**Status: examples only. No query has been run because no Application Insights workspace exists. Screenshots of results must be collected after an Azure deployment.**

> Written against the standard Application Insights tables; column and role names may differ slightly in a real workspace. Untested.

**1. Inferences per hour** — custom metric emitted by the API (`inferences_total`) and `worker_done` logs from the worker.
```kusto
customMetrics
| where name == "inferences_total"
| summarize inferences = sum(valueSum) by bin(timestamp, 1h)
| order by timestamp asc
| render timechart
```
(If OTel exports the counter as a different aggregation in your workspace, use `traces | where message startswith "worker_done" | summarize files=count(), reviews=sum(toint(extract("rows=(\\d+)", 1, message))) by bin(timestamp,1h)`.)

**2. Five slowest files** (worker logs `worker_done file=<name> rows=<n> api_ms=<ms> total_ms=<ms>`).
```kusto
traces
| where message startswith "worker_done"
| extend file = extract("file=(\\S+)", 1, message), totalMs = todouble(extract("total_ms=(\\d+)", 1, message))
| top 5 by totalMs desc
| project timestamp, file, totalMs, message
```

**3. Distribution of HTTP codes / errors** (API requests via OpenTelemetry + Functions HTTP).
```kusto
requests
| where timestamp > ago(24h)
| summarize requests = count() by resultCode, cloud_RoleName
| order by requests desc
```
Errors and poisoned work: `exceptions | where timestamp > ago(24h) | summarize count() by outerMessage`.

**Alert** (created by `post-deploy.ps1`): failed requests or exceptions in 15 min > 0 to e-mail. Trigger it deliberately with the
failure scenario in README (invalid `API_URL`), then capture a screenshot of the fired alert and the e-mail.
