// Public, user-initiated document search. A search URL is not a verified match.
const ARTICLE_TYPES = new Set(["article", "journal-article", "review-article"]);
const SEARCH_URL = "https://dialnet.unirioja.es/buscar/documentos";

function cleanTerm(value) {
  return typeof value === "string"
    ? value.replace(/["“”«»(){}\[\]*?\\]/g, " ").replace(/\s+/g, " ").trim()
    : "";
}

// Automatic bibliographic matching still supports articles only.
export function isDialnetRecoveryArticle(item) {
  return ARTICLE_TYPES.has(String(item?.type || "").trim().toLowerCase());
}

export function buildDialnetSearchUrl(item) {
  const title = cleanTerm(item?.title);
  if (!title) return null;
  const author = (Array.isArray(item.authors) ? item.authors : [])
    .map(entry => cleanTerm(typeof entry === "string" ? entry : entry?.name))
    .find(Boolean);
  const query = [title, author].filter(Boolean).map(term => '"' + term + '"').join(" ");
  const url = new URL(SEARCH_URL);
  url.searchParams.set("querysDismax.DOCUMENTAL_TODO", query);
  return url.href;
}
