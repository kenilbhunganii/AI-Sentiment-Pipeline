# Machine learning

All values come from `model/evaluation_report.json` unless stated otherwise.

## Task and data

Binary sentiment classification of short reviews. Dataset: UCI *Sentiment Labelled Sentences* (Amazon cells, IMDb, Yelp; 1,000 labelled sentences each), stored in `data/raw/`. Licence as stated on the UCI page: CC BY 4.0 (verify when citing).

## Cleaning (`model/preprocess.py`)

1. Lower-case.
2. Remove HTML tags and URLs.
3. Replace every character other than `a-z`, `0-9`, whitespace and apostrophe with a space.
4. Collapse whitespace and trim.
5. Drop empty results and duplicate texts: 3,000 rows become 2,972 (1,486 positive, 1,486 negative).

The API applies the same function to incoming text; a test checks both implementations agree.

## Split

Stratified 80/20 split, `random_state = 42`: 2,377 training rows (1,189 positive, 1,188 negative) and 595 test rows (297 positive, 298 negative).

## Models

Both are scikit-learn `Pipeline`s with `TfidfVectorizer(sublinear_tf=True)`:

| Candidate | Search grid |
|---|---|
| Logistic Regression (`max_iter=1000`) | n-gram range (1,1) or (1,2); C in 0.5, 1, 5, 10 |
| Multinomial Naive Bayes | n-gram range (1,1) or (1,2); alpha in 0.1, 0.5, 1.0 |
| Majority-class baseline | none |

Hyper-parameters are chosen with `GridSearchCV` (5-fold stratified, scoring F1) on the **training set only**. The candidate with the highest mean CV F1 is exported; the test set is evaluated once afterwards.

## Results (test set, 595 reviews)

| Model | Accuracy | Precision | Recall | F1 | CV F1 |
|---|---|---|---|---|---|
| Majority baseline | 0.4992 | 0.4992 | 1.0000 | 0.6659 | n/a |
| Multinomial NB (alpha 1.0, unigrams) | 0.8185 | 0.8203 | 0.8148 | 0.8176 | 0.8202 |
| **Logistic Regression (C 10, unigrams)** | **0.8437** | **0.8377** | **0.8519** | **0.8447** | 0.8253 |

Confusion matrix of the selected model:

| | Predicted negative | Predicted positive |
|---|---|---|
| True negative | 249 | 49 |
| True positive | 44 | 253 |

Of 298 negatives, 249 (83.6 %) were recognised; of 297 positives, 253 (85.2 %).

## Artefact and performance

`model-1.0.0.joblib`: 0.068 MB (limit 100 MB). Single-review CPU inference over 300 samples: mean 0.521 ms, p95 0.657 ms, max 0.779 ms (limit 1 s). Training environment: Python 3.12.3, scikit-learn 1.9.1, numpy 2.5.5, pandas 3.1.2, joblib 1.6.0. The API image pins scikit-learn 1.9.1 so that the artefact loads identically.

## Reproduce

```bash
python model/preprocess.py
python model/train.py
```

Retraining rewrites `model/evaluation_report.json`; copy it to `web/data/evaluation_report.json` afterwards (a test fails if the two differ).

## Limitations

- Short sentences from three domains; the model may not transfer to long or domain-specific reviews.
- Bag-of-words: no word order, so negation and sarcasm are often missed. In the dashboard test, a review with a positive clause followed by a complaint was labelled positive at 79.5 % confidence.
- Confidence is a probability from logistic regression, not a calibrated guarantee.
- Binary labels only; there is no neutral class.
- No drift monitoring or retraining pipeline.
- About 2.4 k training rows; roughly 84 % accuracy is adequate for demonstrating the pipeline, not a production claim.
