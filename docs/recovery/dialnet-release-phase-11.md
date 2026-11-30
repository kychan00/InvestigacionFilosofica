# Phase 11 — Gated release, selective recovery

The offline compiler consumes an explicitly pinned local corpus, independently
evaluated holdout JSON and operator-reviewed work list. It scans all corpus
shards, retains plausible candidates across shards, rejects overflow, and emits
only packages that pass the existing reviewed-record policy. No new catalog is
published. A publication attestation, audited retrieval and a successful
pairwise gate are prerequisites, not proof of legal rights or scientific truth.
Verify corpus with phase 09 and verify real labels and source bytes separately.

Run only after approval:
    node scripts/recovery/compile-dialnet-release.mjs CORPUS APPROVAL EVALUATION WORKS OUTPUT

APPROVAL: publicationApproved true, retrievalAudited true, reviewReference,
corpusSha256 (SHA-256 of local manifest bytes), evaluationSha256 (SHA-256 of
holdout JSON bytes). WORKS: array of {work, review} using phase 05 public
bibliographic projection and exact revision bindings. Maximum 500 works per
prototype release. Output outside repo. Each package includes only candidates
for a reviewed work; this is not a full-corpus search service. Verify rights
for all included fields and candidates, not just chosen links. Remove private
reviewer information if required by applicable policy before publication.

Runtime: first-party manifest SHA-256 pin in source, hashed work-ID bucket
routing, one bounded partition on demand, 8 in-memory cached partitions,
5-second timeout, no redirects or credentials, integrity check on every
loaded file. Re-evaluate review and expiration on access. Missing, stale,
ambiguous or corrupted releases fall back to public Dialnet search. No
third-party queries or private notes in automatic requests. Production config
is disabled; no manifest or partition is present. To activate, a separately
reviewed commit must publish authorized packages under data/dialnet-recovery/,
pin exact manifest digest and enable config. Roll back by disabling it.
No automatic harvesting, publishing, DOI probes, or full-text access claims.

Final CI will exercise mocked releases and prior tests. Real XML, set IDs,
rights, representative holdout, query-level recall, real data volume and
browser validation with actual release are still blockers. Do not call this
a complete live recovery engine. The external lookup remains useful by itself.
