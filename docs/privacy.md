# Privacy

## Portable local mode

The portable server receives uploads into process memory, scans them and returns a report. It does not write the original file or pasted text to disk. Browser-generated report downloads remain on the user's machine.

## External detector mode

Disabling Offline mode can send text to configured provider or local detector endpoints. MarkProbe cannot control the retention policy of a remote endpoint. Operators must disclose those policies and users must not send confidential content unless the endpoint is authorized for it.

## Reports

Reports include SHA-256, filenames, selected metadata and evidence details. They may reveal software names, authors, dates and other fields embedded in a file. Review a report before sharing it publicly.

## Hosted deployments

A hosted operator should:

- avoid request/body logging;
- remove temporary files immediately;
- encrypt transport;
- add retention controls;
- isolate parsing workers;
- publish an explicit privacy notice;
- keep provider credentials server-side.
