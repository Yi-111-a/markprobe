# Contributing

1. Create a focused branch.
2. Add or update fixtures for every parser change.
3. Keep cryptographic, keyed-watermark, metadata, and heuristic evidence
   separate.
4. Never label a heuristic classifier as an official provider detector.
5. Run `npm test`, the Python test suite, and the portable browser smoke test.
6. Include a short threat-model note for any feature that performs network I/O.
