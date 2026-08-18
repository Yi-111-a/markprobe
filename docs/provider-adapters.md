# Provider adapter contract

Provider adapters translate external detector responses into the MarkProbe evidence schema. They must not alter the semantic meaning of a response to make it look more conclusive.

## Required behavior

- Validate transport responses.
- Normalize only documented statuses.
- Preserve native score and threshold values without cross-provider conversion.
- Include detector and key version identifiers when available.
- Return `unavailable` when configuration or official access is absent.
- Return `insufficient` when the detector explicitly reports insufficient text.
- Return `error` on transport/runtime failure.
- Never convert errors to `not_detected`.

## Anthropic adapter

Environment boundary:

```text
MARKPROBE_ANTHROPIC_DETECTOR_URL
MARKPROBE_ANTHROPIC_DETECTOR_TOKEN
MARKPROBE_ANTHROPIC_DETECTOR_VERSION
```

The transport expects a JSON body containing `text` and a JSON response containing a documented `status`. This boundary can be updated when an official public API contract exists without changing the report schema.

## SynthID adapter

Environment boundary:

```text
MARKPROBE_SYNTHID_URL
```

The local service accepts `text` and `profile`. A profile is meaningful only with an exact model/tokenizer, watermark key/configuration, detector and calibration.

## Adding a provider

1. Add a capability record in `packages/core/src/providers.ts`.
2. Implement a transport function returning one `EvidenceItem`.
3. Add mock response schema tests.
4. Add documentation for availability, minimum length and editing limitations.
5. Add an official source URL and verification date.
6. Do not enable the provider by default until its contract is stable.
