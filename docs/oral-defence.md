# Oral defence preparation (D6): 10 min + 5 min Q&A

## 10-minute outline
1. (1 min) Problem and architecture — event-driven, decoupled, serverless + one container, budget-bound.
2. (2 min) ML: dataset, split, why TF-IDF + LR, results table (acc 0.844 / F1 0.845 vs baseline acc 0.499), honest limits (short sentences, 3 domains).
3. (2 min) API & container: 4 endpoints, validation, tests (32), multi-stage non-root image, scale-to-zero.
4. (2 min) Pipeline: dispatcher validation, queue, idempotent worker (blob name + ETag), retries → poison.
5. (1 min) Observability + CI/CD + security (OIDC, least privilege).
6. (2 min) Live demo, then Azure-for-Students difficulties you **actually** met and how you solved them (📸 fill in).

## Likely questions — short answers
* **Why a queue between dispatcher and worker?** Decouples bursts from the API's capacity; gives retries and a DLQ for free; Event Grid delivery is not the place for slow work.
* **What does "idempotent" mean here?** Same blob name + ETag → same Cosmos id; worker checks then upserts, so a redelivered message cannot double count.
* **Exactly-once?** No. Queues are at-least-once; idempotency makes the *effect* once.
* **What if the API cold-starts?** Scale from 0 takes seconds; the worker has a 30 s read timeout; failures retry up to 5 times.
* **Why Cosmos partition key `/fileName`?** Point-read for idempotency by (id, fileName); `/recent` is a cross-partition query, fine at this volume (400 RU/s shared).
* **How do you avoid secrets?** Managed identities (Function → Storage/Cosmos), OIDC (GitHub → Azure); only IDs in GitHub secrets; App Insights string stored as a Container Apps secret.
* **Why GHCR, not ACR?** ACR Tasks unavailable on student subscriptions; GHCR is free for public repos.
* **Why is the model only ~84 % accurate?** Small data (2.4k rows), bag-of-words ignores context/negation; a transformer would help but breaks the "lightweight CPU" constraint.
* **What would you change for production?** Authenticated `/api/recent`, private networking, IaC (Bicep), staging environment, larger model with monitoring for drift.
* **Poison queue handling?** Inspect message, fix cause, re-queue manually; the `failed` doc tells the dashboard.
