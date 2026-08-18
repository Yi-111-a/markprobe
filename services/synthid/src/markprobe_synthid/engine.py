from __future__ import annotations

from functools import lru_cache
from typing import Any

from .profiles import Profile


def dependency_status() -> dict[str, Any]:
    status: dict[str, Any] = {"torch": False, "transformers": False, "error": None}
    try:
        import torch  # noqa: F401
        status["torch"] = True
        import transformers
        status["transformers"] = True
        status["transformers_version"] = transformers.__version__
    except Exception as exc:  # pragma: no cover - environment dependent
        status["error"] = str(exc)
    return status


@lru_cache(maxsize=4)
def _load_generator(model_name: str, tokenizer_name: str):
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    device = "cuda" if torch.cuda.is_available() else "cpu"
    tokenizer = AutoTokenizer.from_pretrained(tokenizer_name)
    if tokenizer.pad_token_id is None:
        tokenizer.pad_token = tokenizer.eos_token
    model = AutoModelForCausalLM.from_pretrained(model_name)
    model.to(device)
    model.eval()
    return tokenizer, model, device


@lru_cache(maxsize=4)
def _load_detector(detector_model_name: str):
    from transformers import (
        AutoTokenizer,
        BayesianDetectorModel,
        SynthIDTextWatermarkDetector,
        SynthIDTextWatermarkLogitsProcessor,
    )

    detector_model = BayesianDetectorModel.from_pretrained(detector_model_name)
    config = detector_model.config
    watermarking_config = dict(config.watermarking_config)
    logits_processor = SynthIDTextWatermarkLogitsProcessor(
        **watermarking_config,
        device="cpu",
    )
    tokenizer = AutoTokenizer.from_pretrained(config.model_name)
    detector = SynthIDTextWatermarkDetector(
        detector_model,
        logits_processor,
        tokenizer,
    )
    return tokenizer, detector, detector_model


def generate_text(profile: Profile, prompt: str, max_new_tokens: int, temperature: float, top_k: int, top_p: float, watermark: bool) -> dict:
    from transformers import SynthIDTextWatermarkingConfig

    tokenizer, model, device = _load_generator(profile.model_name, profile.tokenizer_name)
    inputs = tokenizer(prompt, return_tensors="pt").to(device)
    generation_args: dict[str, Any] = {
        "max_new_tokens": max_new_tokens,
        "do_sample": True,
        "temperature": temperature,
        "top_k": top_k,
        "top_p": top_p,
        "pad_token_id": tokenizer.pad_token_id,
    }
    if watermark:
        generation_args["watermarking_config"] = SynthIDTextWatermarkingConfig(
            keys=list(profile.keys),
            ngram_len=profile.ngram_len,
            context_history_size=profile.context_history_size,
            sampling_table_seed=profile.sampling_table_seed,
            sampling_table_size=profile.sampling_table_size,
        )
    output = model.generate(**inputs, **generation_args)
    prompt_tokens = int(inputs.input_ids.shape[-1])
    generated = output[:, prompt_tokens:]
    text = tokenizer.batch_decode(generated, skip_special_tokens=True)[0]
    return {
        "text": text,
        "prompt_tokens": prompt_tokens,
        "generated_tokens": int(generated.shape[-1]),
    }


def _extract_detector_score(raw_output: Any) -> float:
    """Normalize detector outputs across supported Transformers releases.

    Current BayesianDetectorModel-backed SynthID detectors may return a tuple
    whose first item contains posterior probabilities. Keeping this logic in
    one place avoids treating a container object as a tensor.
    """
    value = raw_output
    if isinstance(value, tuple):
        if not value:
            raise ValueError("The SynthID detector returned an empty tuple.")
        value = value[0]
    elif hasattr(value, "posterior_probabilities"):
        value = value.posterior_probabilities
    elif hasattr(value, "scores"):
        value = value.scores

    if not hasattr(value, "detach"):
        raise TypeError(f"Unsupported SynthID detector output: {type(value).__name__}")
    return float(value.detach().cpu().reshape(-1)[0].item())


def detect_text(profile: Profile, text: str) -> dict:
    if not profile.detector_model:
        return {
            "status": "unavailable",
            "score": None,
            "threshold": profile.threshold,
            "token_count": None,
            "detector_version": None,
            "explanation": "A matching trained Bayesian detector is not configured for this profile.",
        }

    tokenizer, detector, detector_model = _load_detector(profile.detector_model)
    tokenized = tokenizer([text], return_tensors="pt")
    token_count = int(tokenized.input_ids.shape[-1])
    if token_count < profile.minimum_detection_tokens:
        return {
            "status": "insufficient",
            "score": None,
            "threshold": profile.threshold,
            "token_count": token_count,
            "detector_version": profile.detector_model,
            "explanation": f"The matching tokenizer produced {token_count} tokens; at least {profile.minimum_detection_tokens} are required by this profile.",
        }
    raw_score = detector(tokenized.input_ids)
    score = _extract_detector_score(raw_score)
    threshold = profile.threshold
    if threshold is None:
        status = "unavailable"
        explanation = "The detector produced a score, but no empirically calibrated decision threshold is configured."
    else:
        status = "detected" if score >= threshold else "not_detected"
        explanation = "The score was compared with the threshold calibrated for this exact local profile."
    return {
        "status": status,
        "score": score,
        "threshold": threshold,
        "token_count": token_count,
        "detector_version": getattr(detector_model.config, "_name_or_path", profile.detector_model),
        "explanation": explanation,
    }
