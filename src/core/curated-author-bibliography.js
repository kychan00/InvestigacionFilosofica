import {
  CURATED_AUTHOR_BIBLIOGRAPHIES
} from "../data/curated-author-bibliography.js";
import {
  findCuratedAuthorIdentity
} from "./author-curated-identities.js";

import {HEIDEGGER_BIBLIOGRAPHY, HEIDEGGER_OPENALEX_ID, HEIDEGGER_WIKIDATA_ID} from "../data/heidegger-bibliography.js";
import {normalizeAuthorName} from "./remote-author-resolution.js";

const heideggerNames = new Set(["Martin Heidegger","Martín Heidegger","Heidegger, Martin","Heidegger Martin","Heidegger, Martin, 1889-1976","Heidegger, Martin 1889-1976"].map(normalizeAuthorName));
function historicalBibliography(author) {
  const name = normalizeAuthorName(author.displayName || author.sourceDisplayName || "");
  const sourceName = normalizeAuthorName(author.sourceDisplayName || author.displayName || "");
  const id = String(author.id || "").match(/^(?:https?:\/\/openalex\.org\/)?A?(\d+)$/i)?.[1];
  const openalexId = id ? "A"+id : null;
  const qid = String(author.wikidataId || "").replace(/^https?:\/\/www\.wikidata\.org\/entity\//i,"");
  if (author.orcid || author.orcidId || (qid && qid !== HEIDEGGER_WIKIDATA_ID) ||
      (openalexId && openalexId !== HEIDEGGER_OPENALEX_ID)) return null;
  if (!heideggerNames.has(name) || !heideggerNames.has(sourceName)) return null;
  // Exact identifiers are never replaced by a name-only match.
  if (author.id && !id && !qid && !String(author.id).startsWith("name:") &&
      !String(author.id).startsWith("author-name:")) return null;
  return {author:{canonicalName:"Martin Heidegger",wikidataId:HEIDEGGER_WIKIDATA_ID},
    works:HEIDEGGER_BIBLIOGRAPHY.map(cloneWork),source:"Bibliografía verificada"};
}

function normalizeOrcid(value) {
  return String(value || "")
    .replace(/^https?:\/\/orcid\.org\//i, "")
    .trim()
    .toUpperCase();
}

function cloneWork(work) {
  return {
    ...work,
    authors: (work.authors || []).map(author => ({...author})),
    isbn: [...(work.isbn || [])],
    topics: (work.topics || []).map(topic => ({...topic})),
    providers: [...(work.providers || [])],
    sourceRecords: (work.sourceRecords || []).map(source => ({...source})),
    matchedQueries: [...(work.matchedQueries || [])],
    urls: {...(work.urls || {})},
    authorIdentity: {...(work.authorIdentity || {})},
    alternativeTitles: [...(work.alternativeTitles || [])]
  };
}

export function getCuratedAuthorBibliography(author = {}) {
  const historical = historicalBibliography(author);
  if (historical) return historical;
  const identity =
    findCuratedAuthorIdentity(
      author.displayName ||
      author.sourceDisplayName ||
      (author.aliases || [])[0] ||
      ""
    );

  const explicitOrcid = normalizeOrcid(author.orcid);
  const curatedOrcid = normalizeOrcid(identity?.orcid);
  const hasExactCatalogId = Boolean(
    String(author.id || "").match(/(?:openalex\.org\/)?A?\d+$/i)
  );

  // An explicit catalogue identity remains authoritative. A matching name
  // alone must never replace an exact ID belonging to a namesake.
  if (hasExactCatalogId && !explicitOrcid) {
    return {author: identity, works: [], source: null};
  }

  if (explicitOrcid && curatedOrcid && explicitOrcid !== curatedOrcid) {
    return {author: identity, works: [], source: null};
  }

  const requestedOrcid = explicitOrcid || curatedOrcid;
  const key = requestedOrcid;
  const works = key ? CURATED_AUTHOR_BIBLIOGRAPHIES[key] : null;

  if (!works?.length) {
    return {
      author: identity,
      works: [],
      source: null
    };
  }

  return {
    author: identity,
    works: works.map(cloneWork),
    source: "Bibliografía verificada"
  };
}
