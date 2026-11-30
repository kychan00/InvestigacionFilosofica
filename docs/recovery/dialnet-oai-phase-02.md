# Document Recovery Engine · Dialnet OAI-PMH · Phase 02

Status: experimental, offline adapter. No harvested records are shipped, no browser
integration is enabled by this phase, and no scheduled harvesting runs.

## Sources and scope

- Official instructions: https://soporte.dialnet.unirioja.es/portal/es/kb/articles/instrucciones-de-acceso-por-oai-pmh
- Articles endpoint: https://dialnet.unirioja.es/oai/OAIHandler
- Rights: https://dialnet.unirioja.es/info/derechosOAI
- Protocol: https://www.openarchives.org/OAI/openarchivesprotocol.html

OAI-PMH access does not by itself grant unrestricted redistribution of every
metadata field or full text. Review the applicable metadata reuse terms, and
retain rights/provenance. Never copy or proxy PDFs. Use official record URLs.
Do not invent philosophy set identifiers: discover them through ListSets.
Do not interpret a record URL as verified bibliographic identity or full-text access.

## Local operations

Requires Python 3.9+ (standard library only).

    python3 -B tests/dialnet_oai_test.py
    python3 scripts/recovery/dialnet_oai.py --probe Identify
    python3 scripts/recovery/dialnet_oai.py --probe ListSets
    python3 scripts/recovery/dialnet_oai.py --xml local-response.xml --verb ListRecords

The optional network probe makes one request, stops on HTTP errors (including
429/503 with Retry-After) and refuses redirects. Socket timeout and response-size
limit apply. XML parsing rejects DTD/entity declarations and unexpected
namespaces, preserves repeated Dublin Core fields, and distinguishes deleted
headers, protocol errors and legitimate noRecordsMatch. The returned opaque
continuation token is not a completed harvest. Output is JSON on stdout only.

The Node test suite invokes the offline Python contract; Python 3.9+ must be
available in the test environment. Fixtures are synthetic, not harvested records.

## Next phase / gates

1. Confirm live Identify and ListSets, repository granularity, actual philosophy
   set identifiers, metadata rights, and representative Dublin Core records.
2. Implement a checkpointed, rate-limited collector with explicit set allowlist,
   bounded retries, Retry-After handling, date windows, deletion reconciliation,
   opaque token handling, repeated-token guards, atomic commits and manifests.
3. Build a versioned compact candidate index, only after reuse terms permit it.
4. Compare candidate identity against title variants, authors, date, source,
   identifiers, and contradictory evidence. Calibrate with labeled fixtures.
5. Keep unresolved and ambiguous matches separate from verified matches.
6. Integrate on demand, preserve current ranking, and run mobile and desktop gates.

No automatic DOI failure detection, verified matching, database, or live
harvest is claimed at this stage.
