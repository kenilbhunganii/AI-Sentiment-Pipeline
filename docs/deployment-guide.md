# Deployment guide (Azure)

Team: Bhungani Kenil Shaileshbhai, Venil Virani, Dhruv Virani.

**This guide is for a future deployment. Nothing has been deployed.** The scripts in `infra/` were written but not executed; expect small Azure CLI differences and record them in [time-log.md](time-log.md). They create billable resources, so run them only deliberately. The local demo needs none of this (see [user-guide.md](user-guide.md)).

## Prerequisites

- Azure for Students subscription (Owner), Azure CLI 2.9x, PowerShell, a GitHub account.
- A public GitHub repository (needed for the manual approval of the `production` environment), or the private-repository alternative in `infra/README.md`.
- One shared "integration subscription" owned by one team member; the others test locally.

## Steps

| Order | Action | Detail |
|---|---|---|
| 0 | choose a region | `infra\discover-region.ps1`: a region present in the policy list and in the Flex Consumption list |
| 1 | push to `main` | CI runs ruff and pytest and publishes `ghcr.io/<owner>/<repo>/api:1.0.0`; set the package to public |
| 2 | foundation | `infra\deploy.ps1 -Team <t> -Location <region> -AlertEmail <e> -GhOwner <u> -GhRepo <repo>`: providers, resource group with tags, $25 budget with 20/50/80 % alerts, Cosmos DB (first), storage, monitoring (0.2 GB/day cap), Container Apps (0 to 2 replicas), Function App |
| 3 | identity | `infra\setup-identity.ps1 -Team <t> -GhOwner <u> -GhRepo <repo>` (subscription owner, once); add the three GitHub secrets and the `TEAM` variable |
| 4 | deploy | run the *Deploy* workflow and approve the `production` environment: Container Apps image, Function code, dashboard (`index.html`, `style.css`, `app.js`, `data/`, generated `config.js`), smoke test on `/version` |
| 5 | events and alert | `infra\post-deploy.ps1 -Team <t> -AlertEmail <e>` (the Event Grid subscription requires the dispatcher to be deployed first) |
| 6 | verify | upload a valid CSV (result within a minute), an invalid CSV (appears in `rejected/`), and run the poison scenario from the README |
| 7 | clean up | `infra\cleanup.ps1 -Team <t>` right after the defence; keep the proof of deletion |

## Dashboard on Azure

The deploy workflow generates `config.js` with `RECENT_URL` only. To also use the prediction form against the deployed API, add `API_URL` (the Container Apps address) to the generated file and set `CORS_ALLOWED_ORIGINS` on the Container App to the `$web` origin. Otherwise the prediction panel reports that the API is not configured. This was not tested.

## Costs and safety

Follow [cost-report.md](cost-report.md): the budget only notifies. Delete everything after the defence (resources still active 48 hours later are penalised by the assignment).

## Troubleshooting

The table of common Azure for Students errors (`RequestDisallowedByPolicy`, 429 throttling, `AADSTS700213`, role assignment failures and others) is in `infra/README.md`.
