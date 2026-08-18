# Evidence model

MarkProbe answers a narrower question than most “AI detectors”:

> What supported, machine-readable evidence is present, and what conclusions does that evidence permit?

## Evidence classes

### 1. Cryptographic

C2PA manifests can carry signed claims, asset bindings, actions, ingredients and digital source types. MarkProbe distinguishes:

- a manifest or marker appears to be present;
- the claim/signature validates;
- the asset binding validates;
- the signer is recognized or unrecognized by available trust material;
- a supported AI source/action assertion is present.

A valid provenance record without an AI assertion becomes `VERIFIED PROVENANCE`, not `VERIFIED AI INVOLVEMENT`.

### 2. Keyed watermark

A keyed text watermark result is meaningful only for the exact detector, key, model/tokenizer configuration and calibration for which it was built. MarkProbe therefore records:

- provider/profile;
- detector version;
- key identifier where safe;
- token count;
- score and threshold where supplied;
- limitations and availability status.

Missing configuration returns `unavailable`, never `not_detected`.

### 3. Metadata

Metadata includes editable fields such as:

- EXIF software/artist/description;
- PNG text chunks;
- PDF creator/producer fields;
- SVG generator strings;
- audio/video format tags;
- hidden Unicode signals.

Metadata can be removed, copied or forged. MarkProbe surfaces it as supporting evidence only.

### 4. Heuristic

Heuristic models infer patterns rather than verify a secret-key watermark or signature. They are disabled by default and, when added, must use the `heuristic` evidence class.

## Aggregation precedence

1. Invalid cryptographic provenance controls the headline: `PROVENANCE INVALID`.
2. Valid C2PA with supported AI assertion: `VERIFIED AI INVOLVEMENT`.
3. Valid C2PA without supported AI assertion: `VERIFIED PROVENANCE`.
4. Positive keyed detector: `WATERMARK DETECTED`.
5. Metadata or unverified container marker: `SIGNAL FOUND`.
6. Otherwise: `INCONCLUSIVE`.

## Negative conclusions

The following claims are prohibited throughout the project:

- “No watermark means human.”
- “No C2PA means authentic.”
- “Metadata software name proves a specific model generated it.”
- “A generic AI-writing score is a Claude watermark.”
- “A short or edited text with no detectable signal was never processed by AI.”
