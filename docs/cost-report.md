# Cost report

Team: Bhungani Kenil Shaileshbhai, Venil Virani, Dhruv Virani.

**Status: no Azure resources have been created for this project, so there is no actual cost and no billing evidence.** The sections below separate what is known from what the team must still collect. Nothing here is a measured Azure bill.

Budget rules from the assignment: envelope **$25 maximum** on one student's credit, realistic target under $5; tags `projet=dscc`, `equipe=<team>`; budget alerts at 20, 50 and 80 %; resources deleted after the defence.

## 1. Cost of the local demo

Running the API, the dashboard and the tests locally uses no Azure service: **$0**. GitHub Actions and GHCR are free for a public repository.

## 2. Initial estimate for an Azure deployment (15 days)

Source: indicative prices and free grants quoted in the assignment (November 2026). They were not re-checked in the Azure pricing calculator and depend on the region.

| Service | Basis | Estimate |
|---|---|---|
| Functions Flex Consumption | 250,000 executions and 100,000 GB-s free per month | $0 |
| Container Apps (0.25 vCPU, 0.5 GiB, min replicas 0) | free monthly grants; nothing billed at 0 replicas | $0 |
| Event Grid | 100,000 operations free | $0 |
| Storage (blob, queue, `$web`) | a few MB, a few thousand transactions | under $0.20 |
| Cosmos DB Free Tier | 1,000 RU/s and 25 GB free; 400 RU/s used | $0 |
| Application Insights and Log Analytics | 5 GB free ingestion; workspace cap 0.2 GB/day | $0 |
| Alert rule (log alert, 15 min) | per rule per month | under $0.50 |
| GitHub Actions and GHCR | public repository | $0 |
| ACR | not used (GHCR instead) | $0 |
| **Total** | | **about $0 to $1** (assignment range for the whole project: $0 to $3) |

## 3. Actual cost on day 15 (to complete after a deployment)

Evidence required: Cost Analysis screenshot filtered on tag `projet=dscc`.

| Item | Value |
|---|---|
| Deployment date | [TO FILL] |
| Region and justification | [TO FILL] |
| Actual total | $ [TO FILL] |
| Budget alerts received (20 / 50 / 80 %) | [TO FILL] |
| Screenshot file | [TO ADD under docs/screenshots/] |

## 4. Gap analysis (to complete)

Compare section 2 with section 3 and explain differences per service. [TO FILL]

## 5. Proof of deletion (to complete)

Required evidence: `az group delete` output, `az group exists` returning `false`, `az group list -o table` without any `DefaultResourceGroup-*` entry, date and time. `infra/cleanup.ps1` prints this proof. [TO ADD]

Note: an Azure budget only sends notifications; it does not stop spending.
