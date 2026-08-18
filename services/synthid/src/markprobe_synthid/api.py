from __future__ import annotations

import os

import uvicorn
from fastapi import FastAPI, HTTPException

from . import __version__
from .engine import dependency_status, detect_text, generate_text
from .profiles import get_profiles
from .schemas import DetectRequest, DetectResponse, GenerateRequest, GenerateResponse

app = FastAPI(title="MarkProbe SynthID Service", version=__version__)


@app.get("/health")
def health() -> dict:
    deps = dependency_status()
    return {
        "ok": True,
        "service": "markprobe-synthid",
        "version": __version__,
        "dependencies": deps,
        "ready_for_generation": bool(deps.get("torch") and deps.get("transformers")),
        "ready_for_detection": any(p.detector_model and p.threshold is not None for p in get_profiles().values()),
    }


@app.get("/v1/profiles")
def profiles() -> dict:
    return {"profiles": [profile.public_dict() for profile in get_profiles().values()]}


@app.post("/v1/generate", response_model=GenerateResponse)
def generate(request: GenerateRequest) -> GenerateResponse:
    profile = get_profiles().get(request.profile)
    if not profile:
        raise HTTPException(status_code=404, detail="Unknown profile")
    deps = dependency_status()
    if not deps.get("torch") or not deps.get("transformers"):
        raise HTTPException(status_code=503, detail="Install the synthid optional dependencies first")
    try:
        result = generate_text(
            profile,
            request.prompt,
            request.max_new_tokens,
            request.temperature,
            request.top_k,
            request.top_p,
            request.watermark,
        )
    except Exception as exc:  # pragma: no cover - model/runtime dependent
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    return GenerateResponse(
        profile=profile.id,
        text=result["text"],
        prompt_tokens=result["prompt_tokens"],
        generated_tokens=result["generated_tokens"],
        watermarked=request.watermark,
        key_id=f"{profile.id}-local-key" if request.watermark else None,
        limitations=[
            "This output uses a local known-key research profile.",
            "It is not a Claude or Gemini provider watermark.",
        ],
    )


@app.post("/v1/detect", response_model=DetectResponse)
def detect(request: DetectRequest) -> DetectResponse:
    profile = get_profiles().get(request.profile)
    if not profile:
        raise HTTPException(status_code=404, detail="Unknown profile")
    deps = dependency_status()
    if not deps.get("torch") or not deps.get("transformers"):
        return DetectResponse(
            status="unavailable",
            profile=profile.id,
            explanation="Install the synthid optional dependencies first.",
            limitations=["No positive or negative conclusion was drawn."],
            key_id=f"{profile.id}-local-key",
        )
    try:
        result = detect_text(profile, request.text)
    except Exception as exc:  # pragma: no cover - model/runtime dependent
        return DetectResponse(
            status="unavailable",
            profile=profile.id,
            explanation=f"Detector initialization or execution failed: {exc}",
            limitations=["No positive or negative conclusion was drawn."],
            key_id=f"{profile.id}-local-key",
        )
    return DetectResponse(
        status=result["status"],
        profile=profile.id,
        score=result["score"],
        threshold=result["threshold"],
        token_count=result["token_count"],
        detector_version=result["detector_version"],
        key_id=f"{profile.id}-local-key",
        explanation=result["explanation"],
        limitations=[
            "This result applies only to the named local profile, tokenizer, detector, and key.",
            "It does not verify arbitrary Gemini or Claude output.",
            "A negative result does not prove human authorship.",
        ],
    )


def main() -> None:
    uvicorn.run(
        "markprobe_synthid.api:app",
        host=os.getenv("MARKPROBE_SYNTHID_HOST", "127.0.0.1"),
        port=int(os.getenv("MARKPROBE_SYNTHID_PORT", "8127")),
        reload=False,
    )
