"""CLI helper: python model/predict.py "great product, works well" ["another review" ...]"""
import sys
from pathlib import Path

import joblib
from preprocess import clean_text  # same cleaning as used for training

MODEL = Path(__file__).resolve().parent / "model-1.0.0.joblib"
LABELS = {0: "negative", 1: "positive"}


def predict(texts, model=None):
    model = model or joblib.load(MODEL)
    cleaned = [clean_text(t) for t in texts]
    proba = model.predict_proba(cleaned)
    return [{"text": t, "label": LABELS[int(p.argmax())], "confidence": round(float(p.max()), 4)}
            for t, p in zip(texts, proba, strict=True)]


if __name__ == "__main__":
    for r in predict(sys.argv[1:] or ["I love it", "terrible, waste of money"]):
        print(r)
