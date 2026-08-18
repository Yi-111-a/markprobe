# Watermark benchmark protocol

The repository includes the protocol and manifests but does not ship invented performance numbers.

A release-grade known-key text-watermark profile should be evaluated by length bucket (128, 256, 512 and 1024 tokens), with a pre-registered target false-positive rate. Positive and negative samples must use the exact model, tokenizer and watermark configuration.

Recommended transformations:

- whitespace and line-wrap normalization
- punctuation edits
- 5%, 15% and 30% manual edits
- paragraph deletion and reordering
- Markdown/HTML conversion
- translation, reported separately

The benchmark is for measurement. MarkProbe does not expose an automatic “rewrite until undetectable” feature.
