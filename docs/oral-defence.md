# Oral defence preparation

Team: Bhungani Kenil Shaileshbhai, Venil Virani, Dhruv Virani.

Format from the assignment: 10 minutes of presentation plus 5 minutes of questions. Each member presents a part and answers a question about another part. No Azure deployment or recorded demo exists yet; do not state otherwise. Split the sections below among the three members as the team agrees.

## Ten-minute outline

| Min | Topic | Content |
|---|---|---|
| 1 | Problem and architecture | upload to dashboard; decoupling through a queue; serverless plus one container; budget limits |
| 2 | Machine learning | UCI sentences, cleaning, stratified split, TF-IDF with Logistic Regression, results table (accuracy 0.844, F1 0.845, baseline accuracy 0.499), honest limits |
| 2 | API and container | four endpoints, validation, tests, multi-stage non-root image, scale to zero (design) |
| 2 | Pipeline | dispatcher validation, queue retries and poison queue, idempotent worker (blob name and ETag) |
| 1 | Observability, CI/CD, security | OpenTelemetry metrics, KQL, OIDC deployment, no secrets, least privilege |
| 2 | Live local demo and difficulties | demo script A; what is not deployed and why; the Azure for Students restrictions as the team actually met them [TO FILL] |

## Likely questions and accurate answers

**Why a queue between the dispatcher and the worker?** Event delivery should stay fast and the API has limited capacity. The queue absorbs bursts, gives retries and a poison queue, and decouples the two functions.

**What does idempotent mean here?** The item id is a hash of blob name and ETag. The worker looks the id up in Cosmos DB first and upserts the result, so a redelivered message cannot count a file twice.

**Is processing exactly-once?** No. Storage queues are at-least-once; idempotency makes the effect happen once.

**What happens when the API is down?** The worker raises, the message reappears after 30 seconds, and after five deliveries it moves to `inference-requests-poison`. On the last attempt a `failed` document is written so the dashboard can show it. This is implemented in code and covered by logic tests, but the queue runtime was not executed.

**Why Logistic Regression over Naive Bayes?** It had the higher cross-validated F1 on the training set (0.8253 versus 0.8202) and also the higher test F1 (0.8447 versus 0.8176). The selection rule used only the training data.

**Why is accuracy only about 84 %?** About 2.4 k short training sentences and a bag-of-words representation that ignores word order, so negation and mixed opinions are hard. A transformer would likely do better but violates the lightweight CPU constraint.

**What does the confidence value mean?** The highest class probability from logistic regression. It is not a calibrated guarantee.

**Why a baseline?** The classes are balanced, so a majority-class model scores 0.499 accuracy; it shows the real model's gain is not an artefact of class imbalance.

**How do you avoid secrets?** Managed identities for Azure resource access, OIDC federation for GitHub, only identifiers stored in GitHub. The repository was scanned for secret patterns (see testing.md).

**Why GHCR and not ACR?** ACR Tasks are not available on student subscriptions; GHCR is free for public repositories.

**Why Cosmos DB with partition key `/fileName`?** Point reads for the idempotency check; `/api/recent` is a cross-partition query, acceptable at this volume.

**Why was nothing deployed?** The submission is demonstrated locally. The Azure code and scripts are included but unexecuted, which the README and the checklist state openly.

**What would you change for production?** Authentication and rate limiting, private networking, infrastructure as code (Bicep), a staging environment, a larger model with drift monitoring.

**Did you change the API for the dashboard?** Only an optional CORS setting, disabled by default, so a browser page on another origin can call it.

## Pitfalls

Do not claim a deployment, a fired alert, measured Azure costs, a scale-to-zero observation or a poison-queue run: none of these exist yet.
