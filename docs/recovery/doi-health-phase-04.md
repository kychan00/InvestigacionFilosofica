# Phase 04 · DOI health diagnostics

Reference: https://www.doi.org/the-identifier/resources/factsheets/doi-resolution-documentation

This is an offline-tested design with an opt-in single DOI probe, not a live
production service. No automatic network calls, publisher crawler or corpus
mutations. Missing DOI, unsupported syntax, observed handle absence,
registered identifier, temporary failure, restriction and unknown response
are independent states. HTTP 404 alone is not evidence of missing DOI:
require matching handle and Handle response code 100. A registered handle
does not mean full text is accessible. A publisher 404/410 is a separate
observation and cannot invalidate the DOI. Never mark a DOI permanently broken
on one observation. Do not remove or rewrite DOI in the original corpus.

The optional command uses a fixed official host, percent-encoded DOI,
no redirects, one request, socket timeout and bounded JSON response.
It does not inspect publisher landing pages, follow arbitrary URLs,
download PDFs, or send private project metadata. No retry is performed.
The retry-after value is advisory only until a rate-limited scheduler exists.
A syntax rejection means invalid or unsupported by our conservative validator,
not invalid by DOI specification. Future cache keys must be case-insensitive
where supported, preserve original identifiers and use timestamps and expiry.

Usage after approval: python3 scripts/recovery/doi_health.py --doi '10.1000/1'
Offline tests: python3 -B tests/doi_health_test.py
Tests are wired to npm test. Do not run intermediate CI at user's request;
run all checks on a final commit without the skip directive.
