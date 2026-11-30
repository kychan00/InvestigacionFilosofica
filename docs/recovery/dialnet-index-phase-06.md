# Phase 06 — Local index, bounded session cache and record UI

SQLite importer accepts locally supplied XML pages from an explicitly approved
set. Checkpoint and records are committed in one transaction. Opaque token
cycles, out-of-scope active records, conflicting revisions and duplicate page
IDs abort. Tombstones persist. Start a new delta explicitly after a complete
baseline. A checkpoint proves completion of the submitted pages, not that an
operator actually fetched all of Dialnet; request/response provenance and
network collector remain future gates. No harvesting or publication is enabled.
Use a local database outside the repository. Do not commit XML/SQLite files.

Example with authorized local fixtures (not actual set identifiers):
    python3 scripts/recovery/dialnet_index.py --db /tmp/dialnet.sqlite --set fixture --page page.xml
    python3 scripts/recovery/dialnet_index.py --db /tmp/dialnet.sqlite --set fixture --status

JS index uses union of title tokens and DOI postings, including variants.
If more than 200 candidates or limits exceeded, it abstains rather than
truncating. Limits (25k records, 500k postings) are prototype limits,
not a scalable global index. A production corpus needs bounded shards and
audited retrieval coverage. The complete flag applies only to loaded data.
Session cache is memory-only, 64 entries and one minute for non-link outcomes;
reviewed links are recalculated to honor expiry. No network, no browser storage,
no private notes or user profile data. Curated manifest enablement requires
explicit rights approval, but a flag is not proof of rights: the caller must
establish that independently.

Cards retain existing public search; record detail now uses the session
projection, conditionally showing only a reviewed official direct link.
Default session has no manifest, no direct links, no additional traffic.
Do not enable until real OAI-PMH schema/sets, reuse terms, index coverage,
review provenance, calibration and UI regressions are validated. No live
snapshot or export is supplied. Tests prepared but not run per user request.
