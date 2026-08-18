from __future__ import annotations

from pydantic import BaseModel, Field


class DetectRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2_000_000)
    profile: str = "gpt2-dev-v1"


class DetectResponse(BaseModel):
    status: str
    profile: str
    score: float | None = None
    threshold: float | None = None
    token_count: int | None = None
    detector_version: str | None = None
    key_id: str | None = None
    explanation: str
    limitations: list[str]


class GenerateRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=20_000)
    profile: str = "gpt2-dev-v1"
    max_new_tokens: int = Field(default=256, ge=16, le=2048)
    temperature: float = Field(default=0.8, gt=0, le=2)
    top_k: int = Field(default=40, ge=1, le=500)
    top_p: float = Field(default=0.95, gt=0, le=1)
    watermark: bool = True


class GenerateResponse(BaseModel):
    profile: str
    text: str
    prompt_tokens: int
    generated_tokens: int
    watermarked: bool
    key_id: str | None = None
    limitations: list[str]
