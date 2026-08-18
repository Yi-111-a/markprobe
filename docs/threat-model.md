# Threat model

## Assets to protect

- User-submitted text and files.
- Detector credentials and provider tokens.
- Host network boundaries.
- Report integrity and interpretability.
- Availability of a public MarkProbe deployment.

## Threats and controls

### SSRF through URL scanning

Controls:

- HTTP(S) only.
- Embedded credentials rejected.
- Localhost names rejected.
- DNS resolved before each request.
- Private, loopback, link-local, multicast, reserved and documentation ranges blocked.
- Redirects processed manually and revalidated.
- Response byte and redirect limits.

DNS rebinding between validation and connection remains a deployment concern because the built-in `fetch` API performs its own resolution. A hardened public deployment should use an egress proxy or custom dispatcher pinned to the validated address.

### Malicious media parsers

Controls:

- Input size limits.
- Lightweight built-in parsers perform bounds checks.
- FFprobe timeout and output limits.
- Optional native C2PA and metadata tools should run inside an isolated worker/container.
- Raw metadata is escaped before rendering.

### Credential exfiltration

Controls:

- Provider tokens come from environment variables.
- Reports do not include detector tokens.
- Public deployments should use secret managers and outbound allowlists.

### Misleading conclusions

Controls:

- Explicit evidence classes.
- Precedence rules documented and tested.
- Unavailable services never return a negative conclusion.
- Weak C2PA byte markers never become cryptographic validation.
- Every report repeats the absence-of-signal limitation.

### Resource exhaustion

Controls:

- Body and file byte limits.
- URL timeouts.
- Bounded metadata samples.
- Capped displayed Unicode positions and status values.
- Public deployments should add rate limiting and job isolation.

### Privacy leakage

Controls:

- Portable server does not persist uploads.
- GPS fields are excluded from the default report.
- Offline mode prevents provider calls.
- Users are warned before sending confidential text to an external detector.
