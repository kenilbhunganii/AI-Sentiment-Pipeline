# Evidence checklist — everything here must be collected by you (nothing is fabricated)

| # | Evidence | Where it goes | Done |
|---|---|---|---|
| 1 | Azure for Students subscription verified (`az account show`), chosen region + lists 1/2 output | README region section | [ ] |
| 2 | GitHub public repo, green CI run (screenshot) | README / docs | [ ] |
| 3 | `curl https://<api>/predict` response from the Internet | README | [ ] |
| 4 | Container Apps replica count back to 0 | docs | [ ] |
| 5 | Production environment approval + Deploy run; `GET /version` after a commit | docs | [ ] |
| 6 | Valid upload → result in < 1 min; dashboard updated | video | [ ] |
| 7 | Invalid upload in `rejected/` | video | [ ] |
| 8 | Poisoned message in `inference-requests-poison` | video | [ ] |
| 9 | Log Analytics cap 0.2 GB/day + workspace-based App Insights (portal) | docs | [ ] |
| 10 | Two custom metrics visible; alert **fired** + e-mail | video/docs | [ ] |
| 11 | 3 KQL queries with screenshots | README | [ ] |
| 12 | Budget $25 with 20/50/80 % alerts; resource-group tags | docs | [ ] |
| 13 | Cost Analysis (tag `projet=dscc`) actual cost on D15 | cost-report.md | [ ] |
| 14 | Docker image size (`docker image ls`) and `HEALTHCHECK` healthy | README | [ ] |
| 15 | Time log filled with real sessions | time-log.md | [ ] |
| 16 | `az group delete`, `az group exists` = false, `az group list` clean | cost-report.md | [ ] |
| 17 | Demo video ≤ 5 min | D5 | [ ] |
| 18 | Restrictions actually encountered (table in README) | README | [ ] |
| 19 | Replace `<account>/<repo>/<team>` placeholders; check LICENSE name | repo | [ ] |
