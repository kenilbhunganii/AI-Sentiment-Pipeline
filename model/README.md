# Model

* `preprocess.py` – cleaning, de-duplication, stratified 80/20 split (seed 42) → `data/processed/*.csv` (your original file, unchanged).
* `train.py` – compares majority baseline / Logistic Regression / Multinomial NB (TF-IDF), picks the best by 5-fold CV F1 on the
  training set, evaluates once on the test set, exports `model-1.0.0.joblib` and `evaluation_report.json`.
* `predict.py` – CLI: `python model/predict.py "great product"`.

Versioning: semantic. Bump `VERSION` in `train.py`, `MODEL_VERSION` in the Dockerfile / API settings, and the file name together.
Data source: UCI Machine Learning Repository, *Sentiment Labelled Sentences* (Kotzias et al., 2015), CC BY 4.0.
