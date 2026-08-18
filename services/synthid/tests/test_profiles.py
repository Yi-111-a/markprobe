from markprobe_synthid.profiles import get_profiles


def test_default_profile_is_not_claimed_production_ready():
    profile = get_profiles()["gpt2-dev-v1"]
    assert profile.production is False
    assert profile.ngram_len >= 2
    assert len(profile.keys) >= 20
    assert profile.minimum_detection_tokens >= 1


def test_public_profile_redacts_keys():
    public = get_profiles()["gpt2-dev-v1"].public_dict()
    assert set(public["keys"]) == {"<redacted>"}
