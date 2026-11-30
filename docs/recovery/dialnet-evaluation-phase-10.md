# Phase 10 — Scientific evaluation protocol

Two public bibliographic cases (Vilar 2018 and Godoy Domínguez 2018) are
transcribed into a citation pilot with two positive and two cross-paired
negative examples. No OAI data or independent adjudication is claimed.
The cases are from one topic and not independent as a sample of four works.
The Vilar source naming differs ("ArtCultura" vs the fuller Dialnet journal
name); the conservative matcher should abstain without shared DOI evidence.
Godoy's article detail returned 503 during inspection, but journal issue and
author bibliography corroborate its identity. Do not infer DOI absence from
an omitted value. Sources are embedded with each label.

Run locally:
    node scripts/recovery/evaluate-dialnet.mjs tests/fixtures/dialnet-citation-pilot.json

The evaluator reports TP/FP/TN/FN, precision, recall, false-positive and
abstention rates, Wilson lower 95% precision bound, and outcomes by stratum.
Null denotes undefined ratios. Abstained positives count as FN for automatic
strong-candidate recall; abstained negatives are non-promotions, not affirmative
identity rejection. No measured values are claimed until executed.

Real release evaluation requires separately frozen local corpus provenance,
independent human pair labels, two distinct reviewer attestations, source
links, response hashes, and an untouched holdout. Sample independently by
work and journal; separate development from holdout and avoid counting reverse
pairs as independent observations. The script checks format and attestations,
not their truth, independence, sampling quality or the existence of a hash's
underlying bytes. Audit these manually against the corpus.

Proposed pairwise gates: 200+ positive and 200+ negative pairs, nine strata
with 10+ cases each, zero false positives, lower 95% precision bound >= .97,
recall >= .70. These are provisional operational targets, not established
scientific results. Query-level retrieval coverage and ambiguity, per-source
rights, real OAI structure, deployment integrity and visual checks remain
separate release gates. A passing report never authorizes production.

No CI or benchmark execution in phase 10, per user request.
