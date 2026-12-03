
import pandas as pd
import re
from pathlib import Path
from sklearn.model_selection import train_test_split

# Project paths
BASE_DIR = Path(__file__).resolve().parent.parent
RAW_DIR = BASE_DIR / "data" / "raw"
PROCESSED_DIR = BASE_DIR / "data" / "processed"

PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

# Dataset files
DATASETS = {
    "amazon": "amazon_cells_labelled.txt",
    "imdb": "imdb_labelled.txt",
    "yelp": "yelp_labelled.txt"
}


def clean_text(text):
    """Clean and normalize review text."""
    text = str(text).lower()
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"http\S+|www\.\S+", " ", text)
    text = re.sub(r"[^a-z0-9\s']", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def load_dataset(source, filename):
    """Load a tab-separated sentiment dataset."""
    file_path = RAW_DIR / filename

    if not file_path.exists():
        raise FileNotFoundError(f"Dataset not found: {file_path}")

    rows = []

    with open(file_path, "r", encoding="utf-8-sig") as file:
        for line_number, line in enumerate(file, start=1):
            line = line.strip()

            if not line:
                continue

            try:
                review, label = line.rsplit("\t", 1)
                label = int(label)

                if label not in (0, 1):
                    raise ValueError("Invalid sentiment label")

                review = clean_text(review)

                if review:
                    rows.append({
                        "text": review,
                        "label": label,
                        "source": source
                    })

            except ValueError:
                print(f"Skipping invalid line {line_number} in {filename}")

    return rows


def main():
    all_reviews = []

    for source, filename in DATASETS.items():
        reviews = load_dataset(source, filename)
        all_reviews.extend(reviews)
        print(f"{source}: {len(reviews)} records loaded")

    df = pd.DataFrame(all_reviews)

    print("\nRecords before duplicate removal:", len(df))

    # Remove duplicate reviews
    df = df.drop_duplicates(subset=["text"]).reset_index(drop=True)

    print("Records after duplicate removal:", len(df))

    # Save complete cleaned dataset
    all_path = PROCESSED_DIR / "all_reviews.csv"
    df.to_csv(all_path, index=False)

    # Separate training and testing data
    train_df, test_df = train_test_split(
        df,
        test_size=0.20,
        random_state=42,
        stratify=df["label"]
    )

    train_df.to_csv(PROCESSED_DIR / "train.csv", index=False)
    test_df.to_csv(PROCESSED_DIR / "test.csv", index=False)

    print("\nSentiment distribution:")
    print(df["label"].value_counts().sort_index())

    print("\nTraining records:", len(train_df))
    print("Testing records:", len(test_df))

    print("\nDataset files saved successfully!")
    print("Output directory:", PROCESSED_DIR)


if __name__ == "__main__":
    main()
