import json

import pipeline_logic as pl
import pytest

GOOD = b"id,text\n1,great product\n2,awful service\n"


def test_parse_ok():
    reviews, err = pl.parse_reviews(GOOD, 10)
    assert err is None and reviews == ["great product", "awful service"]


def test_parse_accepts_review_column_and_bom():
    reviews, err = pl.parse_reviews("\ufeffReview\nnice\n".encode(), 10)
    assert err is None and reviews == ["nice"]


@pytest.mark.parametrize("content,needle", [
    (b"id,comment\n1,x\n", "schema"),
    (b"", "empty"),
    (b"text\n\n\n", "no non-empty"),
    (b"\xff\xfe\x00bad", "UTF-8"),
    (b"text\n" + b"a\n" * 11, "too many rows"),
])
def test_parse_rejects(content, needle):
    reviews, err = pl.parse_reviews(content, 10)
    assert reviews is None and needle in err


def test_validate_upload():
    assert pl.validate_upload("a.csv", 10, 100) is None
    assert "extension" in pl.validate_upload("a.exe", 10, 100)
    assert "too large" in pl.validate_upload("a.csv", 101, 100)
    assert "empty" in pl.validate_upload("a.csv", 0, 100)


def test_subject_parsing():
    assert pl.blob_name_from_subject(pl.INPUT_PREFIX + "dir/a.csv") == "dir/a.csv"
    with pytest.raises(ValueError):
        pl.blob_name_from_subject("/blobServices/default/containers/other/blobs/a.csv")


def test_idempotency_key_depends_on_name_and_etag():
    a = pl.item_id("a.csv", '"0x1"')
    assert a == pl.item_id("a.csv", '"0x1"')
    assert a != pl.item_id("a.csv", '"0x2"') and a != pl.item_id("b.csv", '"0x1"')
    assert "/" not in a


def test_queue_message_shape():
    m = json.loads(pl.queue_message("a.csv", "0x1", 42))
    assert set(m) == {"id", "blobName", "etag", "size", "timestamp"}


def test_result_doc():
    preds = [{"label": "positive", "confidence": 0.9}, {"label": "negative", "confidence": 0.7},
             {"label": "positive", "confidence": 0.8}]
    d = pl.build_result_doc("a.csv", "e", ["x"] * 3, preds, "1.0.0", 12.0, 30.0)
    assert (d["positive"], d["negative"], d["prediction"], d["status"]) == (2, 1, "positive", "completed")
    assert d["confidence"] == 0.8 and d["id"] == pl.item_id("a.csv", "e")
