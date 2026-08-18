from __future__ import annotations

import os
from dataclasses import asdict, dataclass


@dataclass(frozen=True)
class Profile:
    id: str
    model_name: str
    tokenizer_name: str
    keys: tuple[int, ...]
    ngram_len: int = 5
    context_history_size: int = 1024
    sampling_table_seed: int = 0
    sampling_table_size: int = 65536
    minimum_detection_tokens: int = 128
    threshold: float | None = None
    detector_model: str | None = None
    production: bool = False

    def public_dict(self) -> dict:
        data = asdict(self)
        data["keys"] = ["<redacted>"] * len(self.keys)
        data["key_id"] = f"{self.id}-local-key"
        data["detector_ready"] = bool(self.detector_model)
        return data


DEV_KEYS = (
    654, 400, 836, 123, 340, 443, 597, 160,
    57, 901, 211, 742, 318, 689, 17, 508,
    771, 264, 935, 146, 359, 820, 492, 73,
)


def get_profiles() -> dict[str, Profile]:
    detector = os.getenv("MARKPROBE_SYNTHID_DETECTOR_MODEL") or None
    threshold_raw = os.getenv("MARKPROBE_SYNTHID_THRESHOLD")
    threshold = float(threshold_raw) if threshold_raw else None
    profile = Profile(
        id="gpt2-dev-v1",
        model_name=os.getenv("MARKPROBE_SYNTHID_MODEL", "openai-community/gpt2"),
        tokenizer_name=os.getenv("MARKPROBE_SYNTHID_TOKENIZER", "openai-community/gpt2"),
        keys=DEV_KEYS,
        detector_model=detector,
        threshold=threshold,
        production=False,
    )
    return {profile.id: profile}
