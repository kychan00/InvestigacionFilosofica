# Phase 08 · Opt-in network collector

Official article OAI endpoint and set discovery:
https://soporte.dialnet.unirioja.es/portal/es/kb/articles/instrucciones-de-acceso-por-oai-pmh
Rights: https://dialnet.unirioja.es/info/derechosOAI

The official service exposes metadata for academic harvesting; this does not
establish a blanket right to publish a derived database. No full-text requests,
no HTML scraping, no automatic jobs, no publication, no private user data.
The operator must document the basis for local metadata harvesting. Publication
requires a separate rights decision. The config is an operator attestation,
not a legal permission or cryptographic proof. Keep it outside the repository.

Discover locally (one bounded sequence, no automatic retries):
    python3 scripts/recovery/dialnet_collect.py --discover > /tmp/dialnet-sets.json

Create an approval JSON locally with provider "dialnet", endpoint
"https://dialnet.unirioja.es/oai/OAIHandler", localMetadataHarvestApproved true,
termsUrl "https://dialnet.unirioja.es/info/derechosOAI", reviewReference
(documented review), discovery (the complete returned JSON) and approvedSets
(an array of actual reviewed setSpec values). No example set is claimed real.

Collect after approval:
    python3 scripts/recovery/dialnet_collect.py --db /tmp/dialnet.sqlite --approval /tmp/approval.json --set ACTUAL_SET --pages 1

Default one page, maximum ten per run, at least three seconds between starts,
one process per DB, fixed host, no redirects, 15-second socket timeout and 8 MiB
response cap. HTTP failures stop; Retry-After is persisted locally and prevents
premature resume. The OAI request echo must match; request/response hashes and
approval hash are committed atomically with page/checkpoint. Delta uses the
explicit from value of the prior index command. Expired tokens, missing echoes
or unexpected metadata fail closed and need operator review. Linux/macOS CLI
uses fcntl. No tests or live collection were run in phase 08; fixtures are mocked.
Web inspection of Identify/ListSets was blocked by unsupported XML content type.
The exact live set identifiers and schema remain unknown. No authorized real
snapshot exists yet. Phase 09 requires export and shard validation, including
full provenance and coverage gates. Never interpret local checkpoint completion
as proof of global corpus coverage.
