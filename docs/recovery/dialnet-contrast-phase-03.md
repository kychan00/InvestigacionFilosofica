# Dialnet bibliographic contrast · phase 03
Policy: dialnet-contrast-v1. Experimental, deterministic, offline. No production
link promotion, identity merges, network access or changes to the primary ranking.

The comparator accepts a public corpus article and a phase-02 normalized active
Dialnet record. It keeps the original item immutable, records evidence and
contradictions, and returns insufficient, contradictory, ambiguous or
strong-candidate. The resolver abstains when multiple plausible candidates exist.
Strong-candidate is NOT proof of identity or full-text availability.

## Evidence
- Primary title exact after normalization: 40 points.
- Explicit title variant exact: 25; token Jaccard >= 0.8: 15 (not additive).
- Complete normalized full author roster exact: 30.
- Unique matching publication year: 10.
- Exact journal string: 10.
- Exact DOI and a canonical official record URL: independent gates, not points.

A strong candidate needs a consistent official Dialnet URL and exact primary
title/full author roster, plus either a single shared DOI or a non-generic
title with unique matching year and exact journal. Contradictions veto a match:
different DOI, wholly disjoint complete author lists, incompatible year,
very low title similarity, multiple candidate DOI/years or inconsistent URLs.

The score is a diagnostic (maximum 90 with currently implemented fields),
not a probability or threshold for publication. No ISSN, volume, issue or page
scoring yet: Dublin Core source strings have not been validated against real
Dialnet records. Missing evidence never becomes positive evidence. Names with
initials, variant-only titles and unparsed source strings usually abstain.

## Gates
Synthetic unit fixtures test exact matches, DOI conflicts, incomplete authors,
generic titles, malformed metadata, malicious links, ambiguity and immutability.
Before production: confirm rights and live XML schema; build incremental collector
and labeled evaluation corpus including homonyms, transliteration, same-title
different editions and real citation variants; measure precision, recall and
abstention; add structured ISSN/volume/issue/pages if supported; inspect false
positives; implement external accessibility checks separately. Do not enable
automatic recovery links before these gates are met.

Run: node --test tests/dialnet-contrast.test.mjs
