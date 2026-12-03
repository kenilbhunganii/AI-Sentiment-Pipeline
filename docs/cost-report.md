# Cost report (D3, one page)

**Project**: AI Sentiment Pipeline · **Envelope**: $25 max, target < $5 · **Tags**: `projet=dscc`, `equipe=<team>` · **Region**: 📸 *to fill*

## 1. Initial estimate (15 days; from the assignment's indicative table — Nov 2026 prices, re-check in the Azure calculator)
| Service | Basis | Estimate |
|---|---|---|
| Functions Flex Consumption | free grants 250k executions / 100k GB-s | $0 |
| Container Apps (0.25 vCPU / 0.5 GiB, min 0) | free grants; $0 at 0 replicas | $0 |
| Event Grid | 100k operations free | $0 |
| Storage (blob, queue, $web) | few MB, few thousand transactions | < $0.20 |
| Cosmos DB Free Tier | 1,000 RU/s + 25 GB free (400 RU/s used) | $0 |
| App Insights / Log Analytics | 5 GB free, cap 0.2 GB/day | $0 |
| Alert rule (log, 15 min) | | < $0.50 |
| GitHub Actions / GHCR | public repo | $0 |
| ACR | **not used** (GHCR instead) | $0 |
| **Total** | | **≈ $0 – $1** |

## 2. Actual cost on D15 — 📸 *you must fill from Cost Management*
Cost Analysis screenshot filtered on tag `projet=dscc`: *[insert]* · Actual total: **$ [TO FILL]** · Budget alerts (20/50/80 %) fired: [yes/no]

## 3. Gap analysis — *[TO FILL after seeing the actual cost]*
## 4. Proof of deletion — 📸 *[insert screenshots: `az group exists` = false; `az group list -o table` with no DefaultResourceGroup-*]*, date/time of deletion: [TO FILL]
