// Phase 03: deterministic evidence only. Never mutates corpus identity or asserts access.
import { normalizeText } from "./parser.js";

export const MATCH_POLICY_VERSION = "dialnet-contrast-v1";
const ARTICLE_TYPES = new Set(["article", "journal-article", "review-article"]);
const GENERIC = new Set(["introduccion", "introduction", "editorial", "resena", "review", "prefacio", "preface", "conclusion", "presentacion", "presentation", "prologo", "prologue", "indice", "index"]);
const arr = value => Array.isArray(value) ? value : value == null ? [] : [value];
const text = value => typeof value === "string" ? value.trim() : "";
const norm = value => normalizeText(text(value)).replace(/-/g, " ").replace(/\s+/g, " ").trim();
const distinct = values => [...new Set(values.filter(Boolean))];
const normalized = values => distinct(arr(values).map(norm));
const intersect = (a, b) => a.some(x => b.includes(x));

function doi(value) {
  const v = text(value).replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, "").toLowerCase();
  return /^10\.\d{4,9}\/[^\s?#]+$/u.test(v) ? v : null;
}
function year(value) {
  const v = typeof value === "number" ? String(value) : text(value);
  const m = /^(\d{4})(?:-\d{2}(?:-\d{2})?)?$/.exec(v);
  return m && Number(m[1]) >= 1000 && Number(m[1]) <= 2999 ? m[1] : null;
}
function authorName(value) {
  const name = text(typeof value === "string" ? value : value?.name);
  const parts = name.split(",");
  return norm(parts.length === 2 && parts.every(p => p.trim()) ? parts[1] + " " + parts[0] : name);
}
function authors(values) {
  return arr(values).map(authorName).filter(Boolean).sort();
}
function fullNames(values) {
  return values.length > 0 && new Set(values).size === values.length &&
    values.every(name => name.split(" ").length >= 2 && name.split(" ").every(w => w.length > 1));
}
function sameAuthors(a, b) {
  return a.length === b.length && a.every((name, i) => name === b[i]);
}
function similarity(a, b) {
  if (!a || !b) return 0;
  const x = new Set(a.split(" ")), y = new Set(b.split(" "));
  const shared = [...x].filter(t => y.has(t)).length;
  return shared / (x.size + y.size - shared);
}
function officialUrl(value) {
  return /^https:\/\/dialnet\.unirioja\.es\/servlet\/articulo\?codigo=\d{1,20}$/.test(text(value)) ? value : null;
}

export function contrastDialnetRecord(work, candidate) {
  const result = { policy: MATCH_POLICY_VERSION, provider: "dialnet", candidateId: text(candidate?.oai_id) || null,
    recordUrl: null, status: "insufficient", score: 0, evidence: [], contradictions: [] };
  if (!ARTICLE_TYPES.has(text(work?.type).toLowerCase()) ||
      candidate?.provider !== "dialnet" || candidate?.schema_version !== 1 || candidate?.status !== "active" ||
      !result.candidateId || !candidate.metadata || typeof candidate.metadata !== "object") return result;
  const m = candidate.metadata;
  const aTitle = norm(work.title), bTitles = normalized(m.title);
  const aVariants = normalized([work.title, ...arr(work.titleVariants).map(v => typeof v === "string" ? v : v?.title)]);
  const titleExact = Boolean(aTitle && bTitles.includes(aTitle));
  const variantExact = intersect(aVariants, bTitles);
  let titleSim = 0;
  for (const a of aVariants) for (const b of bTitles) titleSim = Math.max(titleSim, similarity(a,b));
  const aAuthors = authors(work.authors), bAuthors = authors(m.creator);
  const completeRoster = aAuthors.length === arr(work.authors).length && bAuthors.length === arr(m.creator).length;
  const authorExact = completeRoster && fullNames(aAuthors) && fullNames(bAuthors) && sameAuthors(aAuthors,bAuthors);
  const authorConflict = fullNames(aAuthors) && fullNames(bAuthors) && !intersect(aAuthors,bAuthors);
  const aDoi = distinct([doi(work.doi)]), bDois = distinct(arr(m.identifier).map(doi));
  const doiExact = aDoi.length === 1 && bDois.length === 1 && aDoi[0] === bDois[0];
  const aYear = year(work.year), bYears = distinct(arr(m.date).map(year));
  const yearExact = Boolean(aYear && bYears.length === 1 && aYear === bYears[0]);
  const yearConflict = Boolean(aYear && bYears.length && !bYears.includes(aYear));
  const aSource = norm(work.journal || work.venue);
  const sourceExact = Boolean(aSource && normalized(m.source).includes(aSource));
  const genericTitle = !aTitle || GENERIC.has(aTitle) || aTitle.split(" ").length < 2;
  const url = officialUrl(candidate.record_url);
  const urlCandidates = distinct(arr(candidate.record_url_candidates).map(officialUrl));
  const allUrlsOfficial = Array.isArray(candidate.record_url_candidates) && candidate.record_url_candidates.every(officialUrl);
  const urlConsistent = Boolean(url && allUrlsOfficial && urlCandidates.length === 1 && urlCandidates[0] === url);
  const ev = (condition, code, weight=0) => {
    if (condition) { result.evidence.push(code); result.score += weight; }
  };
  const conflict = (condition, code) => { if (condition) result.contradictions.push(code); };

  ev(doiExact, "doi-exact");
  ev(titleExact, "primary-title-exact", 40);
  ev(!titleExact && variantExact, "title-variant-exact", 25);
  ev(!variantExact && titleSim >= .8, "title-similar", 15);
  ev(authorExact, "full-author-roster-exact", 30);
  ev(yearExact, "year-exact", 10);
  ev(sourceExact, "journal-exact", 10);
  ev(urlConsistent, "official-record-url");
  conflict(bDois.length > 1, "multiple-candidate-dois");
  conflict(aDoi.length > 0 && bDois.length > 0 && !intersect(aDoi,bDois), "doi-conflict");
  conflict(authorConflict, "author-conflict");
  conflict(yearConflict, "year-conflict");
  conflict(bYears.length > 1, "multiple-candidate-years");
  conflict(aTitle && bTitles.length > 0 && titleSim < .35, "title-conflict");
  conflict(urlCandidates.length > 1 || (url && !urlConsistent), "record-url-conflict");

  if (result.contradictions.length) {
    result.status = "contradictory";
    return result;
  }
  // Exact DOI is valuable, but not enough on its own if title/authors are absent or inconsistent.
  const doiGate = doiExact && titleExact && authorExact;
  const metadataGate = !genericTitle && titleExact && authorExact && yearExact && sourceExact;
  if (urlConsistent && (doiGate || metadataGate)) {
    result.status = "strong-candidate";
    result.recordUrl = url;
  } else if (doiExact || variantExact || titleSim >= .8) {
    result.status = "ambiguous";
  }
  return result;
}

export function resolveDialnetCandidates(work, candidates) {
  if (!Array.isArray(candidates)) throw new TypeError("Candidates must be an array");
  const evaluations = candidates.map(candidate => contrastDialnetRecord(work, candidate));
  const strong = evaluations.filter(e => e.status === "strong-candidate");
  const relevant = evaluations.filter(e => e.status === "ambiguous");
  // No silent tie-breaking: distinct plausible records require review.
  if (strong.length === 1 && relevant.length === 0) return { status: "strong-candidate", candidate: strong[0], evaluations };
  if (strong.length || relevant.length) return { status: "ambiguous", candidate: null, evaluations };
  return { status: "no-match", candidate: null, evaluations };
}
