# MarkProbe SynthID service

This optional service integrates the production-grade SynthID Text generation
utilities in Hugging Face Transformers. Detection requires a trained Bayesian
detector that matches the watermark configuration and tokenizer.

It does **not** detect arbitrary Gemini or Claude output.

```bash
uv sync --project services/synthid --extra synthid
MARKPROBE_SYNTHID_DETECTOR_MODEL=/path/to/private-detector \
uv run --project services/synthid markprobe-synthid
```

The default `gpt2-dev-v1` profile can generate known-key watermarked text after
model dependencies are installed. It intentionally reports detection as
`unavailable` until a matching trained detector is configured.
