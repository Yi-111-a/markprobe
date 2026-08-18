# MarkProbe architecture

## Design goals

1. Preserve the distinction between cryptographic, keyed-watermark, metadata and heuristic evidence.
2. Keep a fully functional offline path with no third-party service requirement.
3. Make unavailable providers explicit instead of converting missing infrastructure into a negative result.
4. Produce deterministic, machine-readable reports that can be reproduced from the CLI.
5. Treat every uploaded file, URL and manifest as hostile input.

## Runtime paths

```text
Browser / CLI / GitHub Action
            │
            ▼
      Scanner orchestrator
            │
     MIME + SHA-256 + limits
            │
     ┌──────┼────────┬──────────┬───────────────┐
     ▼      ▼        ▼          ▼               ▼
 Metadata  C2PA   Unicode   Claude adapter  SynthID adapter
     └──────┴────────┴──────────┴───────────────┘
                         │
                         ▼
                  Evidence aggregator
                         │
                         ▼
               JSON / HTML / MD / SARIF
```

The portable server calls the TypeScript core directly. The Fastify API provides a production-oriented multipart route surface. The Next.js UI and the portable static UI intentionally share the same report schema rather than sharing framework-specific state.

## Packages

- `@markprobe/contracts`: stable report and adapter interfaces.
- `@markprobe/core`: orchestration, security validation, evidence normalization and report generation.
- `@markprobe/cli`: local scanning and CI policies.
- `@markprobe/adapter-c2pa`: convenience re-export for the C2PA adapter.
- `@markprobe/adapter-metadata`: metadata adapter.
- `@markprobe/adapter-unicode`: Unicode adapter.
- `@markprobe/provider-anthropic`: Claude transport boundary.
- `@markprobe/provider-synthid`: local SynthID service boundary.
- `@markprobe/report`: report formatters.
- `@markprobe/github-action`: repository scanning action.

## Report stability

The initial schema identifier is `markprobe.report.v1`. Additive fields may be introduced without changing the identifier. Removing or changing the meaning of existing fields requires a new schema identifier.

Provider-native scores remain under their evidence item. The aggregator never adds or averages scores from unrelated detectors.

## Optional native dependencies

The portable base works without optional packages. Native/large integrations are feature-gated:

- `@contentauth/c2pa-node`: official C2PA reading and verification.
- FFprobe: audio/video/container metadata.
- ExifTool: future extended metadata adapter; current core has lightweight parsers.
- PyTorch + Transformers: local SynthID generation and configured detector execution.

## Deployment profiles

### Local portable

- Node 22+
- In-memory file input
- Static UI and JSON endpoints in one process
- Best choice for demos and sensitive local scans

### Hosted full stack

- Next.js frontend
- Fastify API
- Optional isolated SynthID service
- Reverse proxy/body limits/rate limiting required
- Object persistence intentionally omitted from v1

### CI

- GitHub Action or direct CLI
- Offline by default
- SARIF output
- Default failure policy: invalid provenance only
