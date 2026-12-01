# Phase 05 · Document recovery orchestration

This pure JS module combines the existing public lookup, bibliographic contrast
and DOI observations. It performs no network requests and is not wired into the
browser yet. The original DOI, public record, ranking and private notes are
untouched.

## Independent states

- DOI health: missing, unsupported, registered, observed absence, temporary
  failure, restricted, unknown or unchecked. Evidence is bound to the actual
  DOI and its timestamp. State-specific TTLs are provisional; no permanence.
- Candidate: search-only, no-match, ambiguous, strong-candidate, or
  reviewed-record. A strong candidate is not published as a direct link.
- Full text and publisher access: always unknown/unchecked at this stage.

## Promotion gate

Only an explicitly enabled caller using a trusted curated review manifest can
surface a direct record URL. The manifest binds a review to work ID and metadata,
candidate OAI ID and metadata, datestamp, exact canonical URL, snapshot ID,
policy version, reviewer and time. A contradictory, duplicate, expired or
incomplete record set fails closed. Fingerprints are deterministic revision
bindings, not signatures. Do not accept reviews from remote data or untrusted
users; establish trusted manifest provenance during integration.

The snapshot contract requires a complete candidate batch from an authorized
index, with timestamp, ID and no duplicate IDs. This does NOT prove global
Dialnet completeness; index coverage and retrieval recall must be independently
audited. Limit 200 candidates; never truncate silently. The 30-day snapshot and
90-day review TTLs are experimental. Internal evaluations are diagnostic only;
render only the top-level recordUrl when reviewed-record. Search remains
available in every eligible case.

## Remaining work

No live Dialnet snapshot, collector, manually reviewed real records, publisher
probe, or calibrated benchmark exists yet. Production remains off. Phase 06
must establish a checkpointed collector/index and trusted manifest loader,
rights review, cache limits and UI. Phase 07 must validate actual data and run
all accumulated tests, including privacy, failure, mobile and theme regression.
Do not claim verified full-text access merely because a record exists.

Tests: node --test tests/dialnet-recovery.test.mjs (not run during this phase).
