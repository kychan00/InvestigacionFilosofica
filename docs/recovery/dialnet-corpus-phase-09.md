# Phase 09 — Versioned local corpus

A separate exporter reads the SQLite database in a consistent transaction.
Only complete batches with tracked page history and approved harvest hashes are
eligible. Legacy databases without counters and manually imported pages fail
closed; do not retroactively certify them. Page hashes are local evidence,
not signatures from Dialnet, and cannot prove coverage or rights.

The local export attestation JSON requires provider "dialnet", termsUrl
"https://dialnet.unirioja.es/info/derechosOAI", approvedSet (actual discovered
set), localCorpusExportApproved true, reviewReference, and harvestApprovalHashes
(array of SHA-256 strings of approved harvest configurations).

    python3 scripts/recovery/dialnet_export.py --db /tmp/dialnet.sqlite --approval /tmp/export-approval.json --output /tmp/dialnet-release
    python3 scripts/recovery/dialnet_export.py --verify /tmp/dialnet-release

Outputs deterministic ID-sorted JSON shards with maximum 1000 records and
2 MiB each (64 KiB per record), active/deleted counts and SHA-256 of every shard
plus a content-derived manifest ID. Output is staged before same-filesystem
rename; do not run two exporters for the same destination. The export has
publication disabled and must stay outside the repository. The manifest
verifier detects accidental corruption, not malicious replacement of an
entire manifest; future deployment requires a separately trusted digest.
No full text is included. The metadata projection preserves rights and
source fields. Local export approval is distinct from publication permission.

This is a storage partition format, not yet a query-routed search index.
The phase-06 browser index is still disabled; do not load all shards into a
client or claim that complete local pages equal global corpus completeness.
Phase 10 must evaluate real labeled records, retrieval coverage and provenance.
Phase 11 must implement a trusted deployment mechanism and establish public
reuse permission before activating it. No real dataset was exported, no
tests run and no release uploaded during this phase.
