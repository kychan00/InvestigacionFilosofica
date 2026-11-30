# Phase 07 — audit and release gates

The seven phases now have source implementations and offline regression cases,
but production activation is NOT approved. The browser session still has no
manifest. The only public-facing change is the optional search link. No real
OAI corpus, DOI observations, or curated reviews are published.

## External evidence (2026-11-30)
- OAI-PMH articles endpoint and discovery: https://soporte.dialnet.unirioja.es/portal/es/kb/articles/instrucciones-de-acceso-por-oai-pmh
- Rights: https://dialnet.unirioja.es/info/derechosOAI
- Real article: https://dialnet.unirioja.es/servlet/articulo?codigo=8227130
- Original journal: https://seer.ufu.br/index.php/artcultura/article/view/45621
- Institutional citation: https://portalrecerca.uab.cat/en/publications/arte-y-negatividad-releyendo-a-adorno/

Gerard Vilar, Arte y negatividad: releyendo a Adorno, 2018, ArtCultura.
The Dialnet record reports 15–26, while the original journal PDF citation
reports 15–25. Keep such discrepancies visible; do not silently normalize.
The fixture contains only citation facts and a synthetic OAI envelope. It is
not proof of actual OAI metadata structure, a production review or a rights
approval. The browsing tool could not display the live XML (unsupported MIME)
or validate the exact external search URL. Verify them using approved live
probes before enabling automated recovery.

## Offline gates
Run npm test and node scripts/recovery/benchmark-dialnet.mjs. Synthetic metrics
are policy regression checks, not real-world precision or recall. The common
token index now retains only candidates with exact DOI, normalized title
equality or Jaccard >= .8 before applying the candidate cap, reducing irrelevant
overflow while keeping the contrast policy's plausible candidates. Deliberate
ambiguity and oversized candidate sets still abstain. Timings are observations,
not a guaranteed service-level objective.

## Release checklist (blocking automated recovery)
- Confirm live OAI Identify/ListSets and actual authorized set and metadata
  samples; confirm reuse conditions; no PDF copying.
- Complete network collector, request/response provenance, export of authorized
  snapshots and trusted review manifest with audited source integrity.
- Evaluate independently labeled real positives and hard negatives, variants,
  homonyms, journal ISSNs/volume/issue/pages, coverage and false positives.
- Measure real corpus performance and shard as needed.
- Confirm the public search URL in a live browser; validate result cards and
  record details in all themes at mobile, tablet and desktop breakpoints.
- Verify all checks on the final commit, including core health and mobile UI.

All tests are local fixtures, no network calls from CI in the added suite.
Do not merge as a complete automatic engine or enable it on the basis of
synthetic results alone. The final commit intentionally does not skip CI.
