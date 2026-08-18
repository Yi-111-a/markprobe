# MarkProbe v1.0.0

MarkProbe v1.0.0 is the first complete evidence-oriented release.

## Included

- Dependency-free portable Web scanner and JSON API.
- Cross-platform CLI with JSON, Markdown, HTML and SARIF exports.
- C2PA official-SDK adapter plus an honest unverified-marker fallback.
- Claude provider adapter that remains unavailable until a detector endpoint is configured.
- Optional exact-profile SynthID Text generation/detection service.
- Metadata, hidden Unicode and URL-security adapters.
- Next.js/Fastify hosted stack.
- GitHub Action, Docker deployment, deterministic fixtures and automated tests.
- Bilingual README, product screenshots, demo GIF and social artwork.

## Known boundaries

- The repository does not include Anthropic or Google private detector keys.
- Official Claude detection is not emulated with a generic AI classifier.
- The default local SynthID profile can generate after model installation, but detection remains unavailable until a matching trained detector and calibrated threshold are supplied.
- C2PA byte markers are not reported as valid credentials when the official SDK is absent.
- Absence of supported signals never proves human authorship.
