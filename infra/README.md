# Infrastructure — run by you, in order

All scripts are PowerShell (Windows) wrappers around the Azure CLI (2.9x). None runs automatically; each prints what it does.
Nothing here was executed during authoring (no Azure account, no PowerShell, no Docker available) — expect to fix small CLI-syntax
differences, and record them in `docs/time-log.md`.

## 0. Account
1. Create **Azure for Students** (school e-mail, no card) and complete verification. 2. Install Azure CLI + `az login`.
3. `az account show` must show the student subscription; you are Owner of it.

## 1. Scripts
| Order | Script | What it does |
|---|---|---|
| 0 | `discover-region.ps1` | read-only: allowed regions ∩ Flex Consumption regions |
| 1 | `deploy.ps1 -Team <t> -Location <r> -AlertEmail <e> -GhOwner <u> -GhRepo <repo>` | providers, RG + tags, **budget $25 (20/50/80 %)**, Cosmos (first), storage, monitoring (0.2 GB/day), Container Apps (probes, 0–2), Function App (identity settings, CORS) |
| 2 | `setup-identity.ps1 -Team <t> -GhOwner <u> -GhRepo <repo> [-Private]` | role assignments (once, owner) + GitHub OIDC identity; prints the 3 secrets |
| 3 | GitHub → *Deploy* workflow | API image update, Functions code, dashboard upload |
| 4 | `post-deploy.ps1 -Team <t> -AlertEmail <e>` | Event Grid subscription (needs the dispatcher deployed) + action group + alert |
| 5 | `cleanup.ps1 -Team <t>` | deletes the RG, prints proof of deletion |

Prerequisite for step 1: push once to `main` so CI publishes `ghcr.io/<owner>/<repo>/api:1.0.0`, then set the package visibility to **Public**.

## 2. Private repository alternative
Environments + required reviewers are not available on private repos with GitHub Free/Pro/Team. Run `setup-identity.ps1 -Private`
(federated subject `repo:<account>/<repo>:ref:refs/heads/main`), delete the `environment: production` line in `deploy.yml`, and deploy with the manual
`workflow_dispatch` trigger. Explain this in the README.

## 3. Troubleshooting
| Symptom | Action |
|---|---|
| `RequestDisallowedByPolicy` | resource in a non-allowed region → use a region from `discover-region.ps1` |
| 429 "App Service Plan Create throttled" | wait a few minutes, retry once, else next allowed region |
| Cosmos "high demand" / EUAP-only | CLI (already used); try another allowed region; last resort Table Storage (replace `cosmos()` in `function_app.py` with `azure-data-tables`; PK = day, RK = id) |
| `AuthorizationFailed ... roleAssignments/write` | run `setup-identity.ps1` as subscription Owner |
| `AADSTS700213` | federated subject differs from the job context (environment vs branch) |
| Event Grid subscription fails | dispatcher not deployed yet — run Deploy first |
| `TasksOperationsNotAllowed` | never use `az acr build`; GHCR is used |
| Container App cannot pull image | make the GHCR package public (or add registry credentials as a Container Apps secret) |

If the Function App can never be created: **plan B** from the assignment (worker as a queue-triggered Container Apps job; dispatcher as an Event Grid
subscription writing straight to the queue with `--endpoint-type storagequeue`). Not implemented here.

## 4. Cost safety
Budget and tags are created first by `deploy.ps1`. Delete everything with `cleanup.ps1` right after the defence (resources active 48 h later: −1 point).
