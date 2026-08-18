<p align="center">
  <img src="assets/brand/markprobe-wordmark.svg" alt="MarkProbe" width="520">
</p>

<p align="center">
  <strong>The open-source AI watermark and content provenance inspector.</strong><br>
  Is it AI? Don’t guess. Inspect the evidence.
</p>

<p align="center">
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="docs/evidence-model.md">Evidence model</a> ·
  <a href="SECURITY.md">Security</a>
</p>

![MarkProbe interface](assets/social/hero-dark.png)

MarkProbe scans text, images, audio, video and PDF files for machine-verifiable provenance signals. It keeps cryptographic provenance, keyed watermarks, editable metadata and statistical heuristics separate instead of collapsing them into a misleading universal “AI percentage.”

> **Interpretation boundary:** `NO SUPPORTED SIGNAL FOUND` is not proof of human authorship.

## What ships in this repository

- A dependency-free portable Web scanner that runs on Node.js 22.
- A cross-platform CLI with JSON, Markdown, HTML and SARIF reports.
- C2PA Content Credentials integration through the optional official Node SDK.
- A safe fallback that reports C2PA/JUMBF byte markers as unverified signals only.
- An Anthropic/Claude detector adapter that stays `PROVIDER_UNAVAILABLE` until an official detector endpoint is configured.
- An optional known-key SynthID Text research service based on Hugging Face Transformers.
- Metadata inspection for PNG, JPEG, GIF, SVG, PDF and FFprobe-supported media.
- Invisible Unicode inspection for zero-width, bidirectional-control, tag and variation-selector characters.
- SSRF-resistant public URL scanning.
- A GitHub Action, generated fixtures, tests, Docker deployment and bilingual documentation.

## Evidence model

| Layer | Examples | What MarkProbe may conclude |
|---|---|---|
| Cryptographic | C2PA signature, claim and asset binding | Verified provenance; verified AI involvement only when a supported AI assertion is present |
| Keyed watermark | Official provider detector or an exact local SynthID profile/key | The named provider/profile likely participated |
| Metadata | EXIF, XMP-like strings, PDF info, workflow fields, invisible Unicode | A supporting signal exists; no provider attribution |
| Heuristic | Optional statistical classifier | Weak indicator only; disabled by default |

MarkProbe never substitutes an ordinary AI-writing classifier for an official Claude, Gemini or other provider watermark detector.

## Quick start — no dependency installation

Requirements: Node.js 22 or newer.

### Windows — one click

Double-click `start-web.cmd`, then open `http://127.0.0.1:3210`.
For the CLI, run `markprobe.cmd doctor` or `markprobe.cmd scan <file> --offline`.

### macOS / Linux

```bash
./markprobe doctor
./markprobe scan fixtures/media/ai-metadata.png --offline
npm start
```

### Windows

```bat
markprobe.cmd doctor
markprobe.cmd scan fixtures\media\ai-metadata.png --offline
npm start
```

Open `http://127.0.0.1:3210` after starting the Web app.

The portable application uses Node’s built-in TypeScript stripping. A compiled portable runtime can also be produced with:

```bash
node scripts/build-portable.mjs
```

## CLI

```bash
markprobe scan <path-or-url>
markprobe scan --text "Paste text here"
markprobe scan --stdin
markprobe c2pa inspect <file>
markprobe c2pa verify <file>
markprobe providers
markprobe doctor
markprobe report report.json --format html --out report.html
```

Examples:

```bash
# Keep all network-based detectors disabled
markprobe scan report.pdf --offline

# Export a reproducible JSON report
markprobe scan image.png --offline --json --out report.json

# Fail CI only when provenance validation is invalid
markprobe scan public/asset.png --offline --fail-on invalid-provenance

# Require configured keyed-watermark providers
markprobe scan essay.txt --strict-providers
```

Exit codes:

| Code | Meaning |
|---:|---|
| 0 | Scan completed and no requested policy triggered |
| 1 | A `--fail-on` policy triggered |
| 2 | Runtime error |
| 3 | Invalid input or command usage |
| 4 | A provider required by `--strict-providers` was unavailable |

## Portable Web API

```text
GET  /api/health
GET  /api/providers
GET  /api/doctor
POST /api/scan/text
POST /api/scan/file
POST /api/scan/url
POST /api/report
```

Example:

```bash
curl -s http://127.0.0.1:3210/api/scan/text \
  -H 'content-type: application/json' \
  -d '{"text":"sample text","offline":true}'
```

## Full-stack development

The portable Web app is the tested, zero-install entry point. The monorepo also contains a Next.js 16 frontend and Fastify 5 API for hosted deployments.

```bash
corepack enable
pnpm install
pnpm dev:web
pnpm dev:api
```

## C2PA Content Credentials

Install the official optional SDK:

```bash
npm install
```

The root project pins `@contentauth/c2pa-node`. When the SDK is unavailable, MarkProbe can only identify weak container markers and must not label a credential as valid. It keeps these separate:

- Manifest presence
- Claim/signature validation
- Asset binding validation
- Signer trust observations
- Generative-AI source/action assertions

Remote manifest fetching is disabled by default. Enable it only for trusted workflows:

```bash
markprobe scan asset.jpg --allow-remote-manifests
```

## Claude watermark adapter

Configure the generic transport only when an official or authorized detector endpoint is available:

```bash
export MARKPROBE_ANTHROPIC_DETECTOR_URL="https://detector.example/v1/detect"
export MARKPROBE_ANTHROPIC_DETECTOR_TOKEN="..."
export MARKPROBE_ANTHROPIC_DETECTOR_VERSION="official-version"
```

Without those values, the adapter returns `unavailable`. It never asks a normal Claude chat model to guess whether it produced the text, and it never replaces the official detector with a heuristic classifier.

## Local SynthID Text research service

The optional Python service is for exact, known-key research profiles. It does **not** detect arbitrary Gemini or Claude output.

```bash
python -m venv .venv
. .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -e "services/synthid[synthid,test]"
markprobe-synthid
```

Then:

```bash
export MARKPROBE_SYNTHID_URL=http://127.0.0.1:8127
markprobe scan essay.txt
```

Generation works when the optional model dependencies and model weights are available. Detection intentionally remains unavailable until a matching trained detector and calibrated threshold are configured:

```bash
export MARKPROBE_SYNTHID_DETECTOR_MODEL=/path/to/matching-detector
export MARKPROBE_SYNTHID_THRESHOLD=0.817
```

The public development key is for fixtures and demonstrations only.

## Tests

Generate deterministic fixtures and run the zero-dependency core suite:

```bash
npm run fixtures
npm test
```

Run the Python tests:

```bash
npm run test:python
```

Create preview media and a release ZIP:

```bash
npm run demo:record
npm run social
npm run package:zip
```

## Docker

```bash
docker compose -f deploy/docker-compose.yml up --build
```

Services:

- Portable Web/API: `http://127.0.0.1:3210`
- Optional SynthID service: `http://127.0.0.1:8127`

## GitHub Action

```yaml
name: MarkProbe
on: [push, pull_request]

jobs:
  provenance:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: your-org/markprobe@v1
        with:
          path: public
          recursive: true
          report: markprobe.sarif
          fail-on: invalid-provenance
      - uses: github/codeql-action/upload-sarif@v3
        with:
          sarif_file: markprobe.sarif
```

Finding verified AI provenance does not fail CI by default. Invalid provenance does.

## Privacy and security

- CLI and portable Web scans are offline by default when the UI toggle is enabled.
- URL scanning blocks private, loopback, link-local, multicast, reserved and cloud-metadata destinations, including redirects.
- The portable server processes uploads in memory and does not persist them.
- The hosted Fastify service should be deployed behind a body-size limit and an isolated worker/container.
- Do not send confidential text to provider detector endpoints unless their data-handling terms are acceptable.

Read [docs/threat-model.md](docs/threat-model.md) and [SECURITY.md](SECURITY.md) before deploying a public instance.

## Project status

`v1.0.0` is an evidence-oriented foundation, not a universal detector. The portable Web app, CLI, metadata/Unicode adapters, safe URL validator, report exporters and fallback behavior are runnable without external packages. Official C2PA validation requires its optional SDK. Exact SynthID detection requires a matching model, tokenizer, watermark configuration, detector and calibration. Claude detection requires an official or authorized detector endpoint.

## License

Code: Apache-2.0. Project-generated fixtures and promotional media: CC0-1.0 unless noted otherwise.
