// Private research notebook: pure data contract, independent of Firebase and UI.
export const NOTE_SCHEMA_VERSION = 1;
export const NOTE_TYPES = Object.freeze(["reflection", "idea", "quote", "contradiction", "question", "connection"]);
export const LOCATOR_TYPES = Object.freeze(["page", "paragraph", "section", "other"]);
export const NOTE_COLLECTIONS = Object.freeze(["notes", "noteLinks", "noteBoards"]);

function field(value, max, label, {required = false, verbatim = false} = {}) {
  if (value == null) value = "";
  if (typeof value !== "string") throw new TypeError(label + ": invalid text");
  const result = verbatim ? value : value.trim();
  if (required && !result.trim()) throw new Error(label + ": required");
  if (result.length > max) throw new Error(label + ": too long");
  return result;
}

export function noteDocumentId(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 512 ||
      value.includes("/") || value === "." || value === ".." || /^__.*__$/.test(value)) {
    throw new Error("invalid-document-id");
  }
  return value;
}

export function noteScope(uid, projectId) {
  return ["users", noteDocumentId(uid), "projects", noteDocumentId(projectId)];
}

function safeUrl(value) {
  if (!value) return "";
  try {
    const u = new URL(value);
    return ["https:", "http:"].includes(u.protocol) && !u.username && !u.password ? u.href : "";
  } catch { return ""; }
}

function yearValue(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 9999 ? n : null;
}

function authorSnapshot(value) {
  return (Array.isArray(value) ? value : []).slice(0, 40).map(a => {
    const name = typeof a === "string" ? a : a?.name;
    return {name: field(name, 300, "author"), id: field(a?.id, 500, "authorId"),
      orcid: field(a?.orcid, 120, "orcid"), sourceName: field(a?.sourceName, 300, "sourceName")};
  }).filter(a => a.name);
}

export function captureNoteSource(work) {
  if (!work || typeof work !== "object") throw new Error("missing-work");
  const snapshot = work.recordSnapshot || {};
  const doi = String(work.doi || snapshot.doi || "").replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "").trim();
  return {
    workId: noteDocumentId(work.id),
    sourceRecordId: field(work.sourceRecordId || snapshot.id, 700, "sourceRecordId"),
    title: field(work.title || snapshot.title, 600, "title", {required:true}),
    authors: authorSnapshot(snapshot.authors?.length ? snapshot.authors : work.authors),
    year: yearValue(work.year ?? snapshot.year),
    type: field(work.type || snapshot.type, 120, "type"),
    journal: field(work.journal || snapshot.journal, 500, "journal"),
    doi: /^10\.\d{4,9}\/\S+$/i.test(doi) ? field(doi, 300, "doi") : "",
    url: safeUrl(work.referenceUrl || snapshot.urls?.canonical || snapshot.urls?.primary),
    volume: field(String(work.volume ?? snapshot.volume ?? ""), 80, "volume"),
    issue: field(String(work.issueNumber ?? work.issue ?? snapshot.issueNumber ?? snapshot.issue ?? ""), 80, "issue"),
    publicationPages: field(String(work.pages ?? snapshot.pages ?? ""), 100, "publicationPages"),
    publisher: field(work.publisher || snapshot.publisher, 500, "publisher"),
    institution: field(work.institution || snapshot.institution, 500, "institution"),
    thesisType: field(work.thesisType || snapshot.thesisType, 120, "thesisType"),
    editionLabel: field(work.editionLabel || snapshot.editionLabel, 240, "editionLabel"),
    originalYear: yearValue(work.originalYear ?? snapshot.originalYear),
    translator: field(work.translator || snapshot.translator, 500, "translator")
  };
}

// Consulted edition is separate from the original record and from the locator.
export function normalizeNoteInput(input) {
  if (!input || !NOTE_TYPES.includes(input.type)) throw new Error("invalid-note-type");
  const type = input.type;
  const locatorType = input.locator?.type || "page";
  if (!LOCATOR_TYPES.includes(locatorType)) throw new Error("invalid-locator-type");
  const locatorValue = field(input.locator?.value, 120, "locator", {required:type === "quote"});
  const edition = input.edition || {};
  const tags = Array.from(new Set((Array.isArray(input.tags) ? input.tags : [])
    .map(t => field(t, 80, "tag")).filter(Boolean)));
  if (tags.length > 30) throw new Error("too-many-tags");
  return {
    type, title: field(input.title, 240, "noteTitle"),
    body: field(input.body, 24000, "body", {required:true, verbatim:true}),
    locator: {type:locatorType, value:locatorValue},
    edition: {
      label: field(edition.label, 240, "edition"),
      year: yearValue(edition.year),
      originalYear: yearValue(edition.originalYear),
      translator: field(edition.translator, 500, "translator"),
      publisher: field(edition.publisher, 500, "editionPublisher"),
      url: safeUrl(edition.url)
    },
    bibliography: {
      kind: ["article","book","thesis"].includes(input.bibliography?.kind) ? input.bibliography.kind : "",
      authors: field(input.bibliography?.authors, 12000, "apaAuthors"),
      noAuthor: input.bibliography?.noAuthor === true,
      title: field(input.bibliography?.title, 600, "apaTitle"),
      journal: field(input.bibliography?.journal, 500, "apaJournal"),
      volume: field(input.bibliography?.volume, 80, "apaVolume"),
      issue: field(input.bibliography?.issue, 80, "apaIssue"),
      pages: field(input.bibliography?.pages, 100, "apaPages"),
      publisher: field(input.bibliography?.publisher, 500, "apaPublisher"),
      institution: field(input.bibliography?.institution, 500, "apaInstitution"),
      thesisType: field(input.bibliography?.thesisType, 120, "apaThesisType"),
      doi: field(input.bibliography?.doi, 300, "apaDoi"),
      url: safeUrl(input.bibliography?.url)
    },
    tags, pinned: input.pinned === true,
    includeInAtlas: input.includeInAtlas !== false
  };
}

export function newResearchNote(work, input) {
  return {schemaVersion:NOTE_SCHEMA_VERSION, source:captureNoteSource(work), ...normalizeNoteInput(input)};
}

export function editResearchNote(existing, input) {
  if (existing?.schemaVersion !== NOTE_SCHEMA_VERSION || !existing.source?.workId) {
    throw new Error("unsupported-note");
  }
  return normalizeNoteInput(input);
}
