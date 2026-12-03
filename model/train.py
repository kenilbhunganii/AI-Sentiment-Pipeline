"""Train, compare and export the sentiment model.

Usage (from repo root):  python model/train.py
Reads data/processed/{train,test}.csv (made by preprocess.py), writes
model/model-<VERSION>.joblib and model/evaluation_report.json.
Hyper-parameters are chosen by 5-fold CV on the TRAIN set only; the test set
is used once, for the final report.
"""
import json
import platform
import statistics
import time
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.dummy import DummyClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.model_selection import GridSearchCV, StratifiedKFold
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import Pipeline

VERSION = "1.0.0"
SEED = 42
BASE = Path(__file__).resolve().parent.parent
DATA = BASE / "data" / "processed"
OUT = Path(__file__).resolve().parent
LABELS = {0: "negative", 1: "positive"}


def tfidf():
    return TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, min_df=1)


def candidates():
    """name -> (pipeline, param grid)."""
    return {
        "logistic_regression": (
            Pipeline([("tfidf", tfidf()),
                      ("clf", LogisticRegression(max_iter=1000, random_state=SEED))]),
            {"tfidf__ngram_range": [(1, 1), (1, 2)], "clf__C": [0.5, 1, 5, 10]},
        ),
        "multinomial_nb": (
            Pipeline([("tfidf", tfidf()), ("clf", MultinomialNB())]),
            {"tfidf__ngram_range": [(1, 1), (1, 2)], "clf__alpha": [0.1, 0.5, 1.0]},
        ),
    }


def metrics(y_true, y_pred):
    return {
        "accuracy": round(accuracy_score(y_true, y_pred), 4),
        "precision": round(precision_score(y_true, y_pred), 4),
        "recall": round(recall_score(y_true, y_pred), 4),
        "f1": round(f1_score(y_true, y_pred), 4),
        # rows = true [neg, pos], cols = predicted [neg, pos]
        "confusion_matrix": confusion_matrix(y_true, y_pred).tolist(),
    }


def latency_ms(model, texts, n=300):
    """Single-review CPU inference latency."""
    model.predict(["warm up"])
    times = []
    for t in texts[:n]:
        s = time.perf_counter()
        model.predict_proba([t])
        times.append((time.perf_counter() - s) * 1000)
    times.sort()
    return {"samples": len(times), "mean_ms": round(statistics.mean(times), 3),
            "p95_ms": round(times[int(0.95 * len(times)) - 1], 3),
            "max_ms": round(times[-1], 3)}


def main():
    train = pd.read_csv(DATA / "train.csv")
    test = pd.read_csv(DATA / "test.csv")
    xtr, ytr = train["text"].fillna("").tolist(), train["label"].to_numpy()
    xte, yte = test["text"].fillna("").tolist(), test["label"].to_numpy()

    results, fitted = {}, {}

    base = Pipeline([("tfidf", tfidf()),
                     ("clf", DummyClassifier(strategy="most_frequent"))]).fit(xtr, ytr)
    results["majority_baseline"] = {"test": metrics(yte, base.predict(xte))}

    cv = StratifiedKFold(5, shuffle=True, random_state=SEED)
    for name, (pipe, grid) in candidates().items():
        gs = GridSearchCV(pipe, grid, scoring="f1", cv=cv, n_jobs=1).fit(xtr, ytr)
        fitted[name] = gs.best_estimator_
        results[name] = {
            "best_params": {k: str(v) for k, v in gs.best_params_.items()},
            "cv_f1_mean": round(gs.best_score_, 4),
            "test": metrics(yte, gs.best_estimator_.predict(xte)),
        }
        print(name, results[name]["cv_f1_mean"], results[name]["test"]["f1"])

    # Model selection on CV F1 (train data only) - never on the test set.
    best = max(fitted, key=lambda n: results[n]["cv_f1_mean"])
    model = fitted[best]
    path = OUT / f"model-{VERSION}.joblib"
    joblib.dump(model, path, compress=3)

    # Verify the exported artefact reloads and reproduces the test predictions.
    reloaded = joblib.load(path)
    assert (reloaded.predict(xte) == model.predict(xte)).all()

    report = {
        "model_version": VERSION,
        "selected_model": best,
        "selection_rule": "highest 5-fold CV F1 on the training set",
        "random_seed": SEED,
        "dataset": {
            "name": "UCI Sentiment Labelled Sentences (Amazon, IMDb, Yelp)",
            "train_rows": len(train), "test_rows": len(test),
            "train_positive": int(ytr.sum()), "train_negative": int((ytr == 0).sum()),
            "test_positive": int(yte.sum()), "test_negative": int((yte == 0).sum()),
        },
        "labels": LABELS,
        "results": results,
        "artefact": {"file": path.name,
                     "size_mb": round(path.stat().st_size / 1e6, 3),
                     "limit_mb": 100},
        "inference_cpu": latency_ms(reloaded, xte),
        "environment": {"python": platform.python_version(),
                        "scikit_learn": sklearn.__version__,
                        "numpy": np.__version__, "pandas": pd.__version__,
                        "joblib": joblib.__version__},
    }
    (OUT / "evaluation_report.json").write_text(json.dumps(report, indent=2))
    print(f"\nSelected: {best} | size {report['artefact']['size_mb']} MB | "
          f"latency {report['inference_cpu']}")


if __name__ == "__main__":
    main()
