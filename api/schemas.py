from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

MAX_CHARS = 5000
MAX_BATCH = 500


class PredictRequest(BaseModel):
    """Send either one review in `text` or many in `texts` (not both)."""
    model_config = ConfigDict(extra="forbid")

    text: str | None = Field(default=None, max_length=MAX_CHARS,
                             examples=["The battery life is excellent."])
    texts: list[str] | None = Field(default=None, min_length=1, max_length=MAX_BATCH)

    @field_validator("text")
    @classmethod
    def _text_not_blank(cls, v):
        if v is not None and not v.strip():
            raise ValueError("text must not be blank")
        return v

    @field_validator("texts")
    @classmethod
    def _texts_ok(cls, v):
        if v is not None:
            for t in v:
                if not t.strip() or len(t) > MAX_CHARS:
                    raise ValueError(f"each text must be 1-{MAX_CHARS} non-blank characters")
        return v

    @model_validator(mode="after")
    def _exactly_one(self):
        if (self.text is None) == (self.texts is None):
            raise ValueError("provide exactly one of 'text' or 'texts'")
        return self


class Prediction(BaseModel):
    label: Literal["positive", "negative"]
    confidence: float = Field(ge=0, le=1)


class PredictResponse(BaseModel):
    model_version: str
    count: int
    predictions: list[Prediction]
    duration_ms: float


class HealthResponse(BaseModel):
    status: Literal["ok"]
    model_loaded: bool
    model_load_seconds: float


class VersionResponse(BaseModel):
    api_version: str
    model_version: str


class MetricsResponse(BaseModel):
    predict_calls: int
    reviews_scored: int
    errors: int
    avg_latency_ms: float
    uptime_seconds: float
