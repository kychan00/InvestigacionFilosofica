import { NOTE_COLLECTIONS, noteDocumentId } from "./research-notes-model.js";
import { normalizeWorkBibliography } from "./research-work-bibliography.js";
import { capturePublicRecord } from "./record-deeplink.js?v=20261127-saved-record-v1";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc
} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";

import {
  auth, db,
  firebaseReady
} from "./firebase-client.js";

function requiredDb() {
  if (!firebaseReady() || !db) {
    throw new Error("firebase-not-configured");
  }
  return db;
}

function compactText(value, max = 4000) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function normalizeUrl(value) {
  const text = compactText(value, 2000);
  if (!text) return "";
  try {
    const url = new URL(text);
    return ["http:", "https:"].includes(url.protocol)
      ? url.toString()
      : "";
  } catch {
    return "";
  }
}

function stringHash(value) {
  let hash = 2166136261;
  for (const character of String(value)) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function stableDocumentId(prefix, ...parts) {
  const seed = parts
    .map(part => compactText(part, 1000).toLocaleLowerCase("es"))
    .filter(Boolean)
    .join("|");
  const human = seed
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  return `${prefix}-${human || "item"}-${stringHash(seed || Date.now())}`;
}

function userRef(uid) {
  return doc(requiredDb(), "users", uid);
}

function userCollection(uid, name) {
  return collection(requiredDb(), "users", uid, name);
}

function projectRef(uid, projectId) {
  return doc(requiredDb(), "users", uid, "projects", projectId);
}

function subprojectRef(uid, projectId, subprojectId) {
  return doc(
    requiredDb(),
    "users",
    uid,
    "projects",
    projectId,
    "subprojects",
    subprojectId
  );
}

function projectWorkRef(uid, projectId, workId) {
  return doc(
    requiredDb(),
    "users",
    uid,
    "projects",
    projectId,
    "works",
    workId
  );
}

function projectAuthorRef(uid, projectId, authorId) {
  return doc(
    requiredDb(),
    "users",
    uid,
    "projects",
    projectId,
    "authors",
    authorId
  );
}

function normalizedIdentityName(value) {
  return compactText(value, 300)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function authorIdentityDecisionId(leftName, rightName) {
  const pair = [
    normalizedIdentityName(leftName),
    normalizedIdentityName(rightName)
  ].filter(Boolean).sort();

  return stableDocumentId(
    "author-identity",
    pair[0] || "unknown",
    pair[1] || "unknown"
  );
}

export async function ensureUserProfile(user) {
  if (!user?.uid) return null;

  const ref = userRef(user.uid);
  const snapshot = await getDoc(ref);

  const providerIds = (user.providerData || [])
    .map(provider => provider.providerId)
    .filter(Boolean);

  if (!snapshot.exists()) {
    await setDoc(ref, {
      displayName: compactText(user.displayName, 160),
      email: compactText(user.email, 320),
      photoURL: normalizeUrl(user.photoURL),
      bio: "",
      institution: "",
      website: "",
      accentColor: "#0f62fe",
      profileShell: "default",
      providerIds,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  } else {
    await updateDoc(ref, {
      email: compactText(user.email, 320),
      photoURL: normalizeUrl(user.photoURL),
      providerIds,
      updatedAt: serverTimestamp()
    });
  }

  return ref;
}

export async function getUserProfile(uid) {
  const snapshot = await getDoc(userRef(uid));
  return snapshot.exists()
    ? { id: snapshot.id, ...snapshot.data() }
    : null;
}

export async function updateUserProfileDocument(uid, changes) {
  const allowed = {
    displayName: compactText(changes.displayName, 160),
    bio: compactText(changes.bio, 2000),
    institution: compactText(changes.institution, 300),
    website: normalizeUrl(changes.website),
    accentColor: /^#[0-9a-f]{6}$/i.test(changes.accentColor || "")
      ? changes.accentColor
      : "#0f62fe",
    profileShell: ["default", "territory", "marginalia", "observatory"].includes(changes.profileShell)
      ? changes.profileShell
      : "default",
    updatedAt: serverTimestamp()
  };

  await setDoc(
    userRef(uid),
    allowed,
    { merge: true }
  );
}

/**
 * Persist just the visual shell when a researcher picks a style.
 * Do not overwrite unsaved name, bio or institution fields.
 */
export async function updateUserProfileShell(uid, profileShell) {
  const normalized = ["default", "territory", "marginalia", "observatory"].includes(profileShell)
    ? profileShell
    : "default";
  await setDoc(
    userRef(uid),
    {
      profileShell: normalized,
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );
  return normalized;
}

export function subscribeProjects(uid, callback) {
  const ref = query(
    userCollection(uid, "projects"),
    orderBy("updatedAt", "desc")
  );

  return onSnapshot(ref, snapshot => {
    callback(
      snapshot.docs.map(item => ({
        id: item.id,
        ...item.data()
      }))
    );
  });
}

export async function listUserProjects(uid) {
  const snapshot = await getDocs(query(
    userCollection(uid, "projects"),
    orderBy("updatedAt", "desc")
  ));
  return snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
}

export async function listProjectSubprojects(uid, projectId) {
  const snapshot = await getDocs(query(
    collection(requiredDb(), "users", uid, "projects", projectId, "subprojects"),
    orderBy("updatedAt", "desc")
  ));
  return snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
}

export async function createProject(uid, data) {
  const id = stableDocumentId(
    "project",
    data.title,
    crypto.randomUUID?.() || Date.now()
  );

  await setDoc(projectRef(uid, id), {
    title: compactText(data.title, 240),
    description: compactText(data.description, 2400),
    researchQuestion: compactText(data.researchQuestion, 1200),
    area: compactText(data.area, 300),
    keywords: Array.from(
      new Set(
        (data.keywords || [])
          .map(item => compactText(item, 80))
          .filter(Boolean)
      )
    ).slice(0, 30),
    color: /^#[0-9a-f]{6}$/i.test(data.color || "")
      ? data.color
      : "#0f62fe",
    accentColor: /^#[0-9a-f]{6}$/i.test(data.accentColor || "")
      ? data.accentColor
      : "#8a3ffc",
    status: ["active", "paused", "archived"].includes(data.status)
      ? data.status
      : "active",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  return id;
}

export async function updateProject(uid, projectId, data) {
  await updateDoc(projectRef(uid, projectId), {
    title: compactText(data.title, 240),
    description: compactText(data.description, 2400),
    researchQuestion: compactText(data.researchQuestion, 1200),
    area: compactText(data.area, 300),
    keywords: Array.from(
      new Set(
        (data.keywords || [])
          .map(item => compactText(item, 80))
          .filter(Boolean)
      )
    ).slice(0, 30),
    color: /^#[0-9a-f]{6}$/i.test(data.color || "")
      ? data.color
      : "#0f62fe",
    accentColor: /^#[0-9a-f]{6}$/i.test(data.accentColor || "")
      ? data.accentColor
      : "#8a3ffc",
    status: ["active", "paused", "archived"].includes(data.status)
      ? data.status
      : "active",
    updatedAt: serverTimestamp()
  });
}

export async function deleteProject(uid, projectId) {
  const database = requiredDb();
  // Block notebook transactions before sweeping; retain marker for retry on failure.
  await updateDoc(projectRef(uid, projectId), { deleting: true, updatedAt: serverTimestamp() });

  for (const childCollection of ["subprojects", "works", "authors", ...NOTE_COLLECTIONS]) {
    const snapshot = await getDocs(
      collection(
        database,
        "users",
        uid,
        "projects",
        projectId,
        childCollection
      )
    );

    await Promise.all(
      snapshot.docs.map(item => deleteDoc(item.ref))
    );
  }

  await deleteDoc(projectRef(uid, projectId));
}

export function subscribeSubprojects(uid, projectId, callback) {
  const ref = query(
    collection(
      requiredDb(),
      "users",
      uid,
      "projects",
      projectId,
      "subprojects"
    ),
    orderBy("updatedAt", "desc")
  );

  return onSnapshot(ref, snapshot => {
    callback(
      snapshot.docs.map(item => ({
        id: item.id,
        ...item.data()
      }))
    );
  });
}

export async function createSubproject(uid, projectId, data) {
  const id = stableDocumentId(
    "subproject",
    data.title,
    crypto.randomUUID?.() || Date.now()
  );

  await setDoc(subprojectRef(uid, projectId, id), {
    title: compactText(data.title, 240),
    description: compactText(data.description, 1600),
    color: /^#[0-9a-f]{6}$/i.test(data.color || "")
      ? data.color
      : "#4589ff",
    status: ["active", "paused", "archived"].includes(data.status)
      ? data.status
      : "active",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  return id;
}

export async function updateSubproject(uid, projectId, subprojectId, data) {
  await updateDoc(subprojectRef(uid, projectId, subprojectId), {
    title: compactText(data.title, 240),
    description: compactText(data.description, 1600),
    color: /^#[0-9a-f]{6}$/i.test(data.color || "")
      ? data.color
      : "#4589ff",
    status: ["active", "paused", "archived"].includes(data.status)
      ? data.status
      : "active",
    updatedAt: serverTimestamp()
  });
}

export async function deleteSubproject(uid, projectId, subprojectId) {
  await deleteDoc(subprojectRef(uid, projectId, subprojectId));
}

function normalizeAuthor(author) {
  if (typeof author === "string") {
    return { name: compactText(author, 300) };
  }

  return {
    name: compactText(author?.name || author?.displayName, 300),
    id: compactText(author?.id, 500),
    orcid: compactText(author?.orcid, 120)
  };
}

export function normalizeWork(work, {
  origin = "public-engine",
  privateOnly = false
} = {}) {
  const authors = (work?.authors || [])
    .map(normalizeAuthor)
    .filter(author => author.name);

  const doi = compactText(work?.doi, 300)
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "");

  const referenceUrl =
    normalizeUrl(work?.referenceUrl) ||
    normalizeUrl(work?.urls?.reference) ||
    normalizeUrl(work?.urls?.primary) ||
    normalizeUrl(work?.urls?.canonical) ||
    normalizeUrl(work?.url) ||
    normalizeUrl(work?.openAccess?.url);

  const tags = Array.from(
    new Set(
      [
        ...(work?.tags || []),
        ...(work?.keywords || [])
      ]
        .map(item => compactText(item, 100))
        .filter(Boolean)
    )
  ).slice(0, 40);

  const title = compactText(work?.title, 600);
  const existingNormalizedId =
    ["public-engine", "private-user-entry"].includes(work?.origin) &&
    /^work-[a-z0-9-]+$/i.test(String(work?.id || ""))
      ? String(work.id)
      : "";

  const id = existingNormalizedId || stableDocumentId(
    "work",
    doi || work?.id || work?.openalexId || title,
    authors.map(author => author.name).join("|"),
    work?.year
  );

  return {
    id,
    title,
    authors,
    abstract: compactText(work?.abstract, 12000),
    tags,
    year:
      work?.year !== null &&
      work?.year !== undefined &&
      String(work.year).trim() !== "" &&
      Number.isFinite(Number(work.year))
        ? Number(work.year)
        : null,
    type: compactText(work?.type || work?.workType, 120),
    journal: compactText(work?.journal, 500),
    volume: compactText(work?.volume ?? work?.recordSnapshot?.volume,80),
    issue: compactText(work?.issueNumber ?? work?.issue ?? work?.recordSnapshot?.issue,80),
    pages: compactText(work?.pages ?? work?.publicationPages ?? work?.recordSnapshot?.pages,100),
    publisher: compactText(work?.publisher || work?.recordSnapshot?.publisher,500),
    institution: compactText(work?.institution || work?.recordSnapshot?.institution,500),
    thesisType: compactText(work?.thesisType || work?.recordSnapshot?.thesisType,120),
    editionLabel: compactText(work?.editionLabel || work?.recordSnapshot?.editionLabel,240),
    originalYear: work?.originalYear ?? work?.recordSnapshot?.originalYear ?? null,
    translator: compactText(work?.translator || work?.recordSnapshot?.translator,500),
    doi,
    referenceUrl,
    providers: Array.from(
      new Set(
        (work?.providers || [])
          .map(item => compactText(item, 120))
          .filter(Boolean)
      )
    ).slice(0, 20),
    sourceRecordId: compactText(
      work?.sourceRecordId || work?.openalexId || work?.id,
      700
    ),
    origin,
    privateOnly: Boolean(privateOnly),
    ...(privateOnly ? {} : { recordSnapshot: capturePublicRecord(work) })
  };
}

export async function saveLibraryWork(uid, work, options = {}) {
  const normalized = normalizeWork(work, options);

  await setDoc(
    doc(requiredDb(), "users", uid, "library", normalized.id),
    {
      ...normalized,
      savedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );

  return normalized;
}

export function subscribeWorkBibliographies(uid,onChange,onError=()=>{}){
  if(auth?.currentUser?.uid!==uid||auth.currentUser.emailVerified!==true)throw new Error("verified-owner-required");
  let active=true;
  const off=onSnapshot(userCollection(uid,"workBibliographies"),snapshot=>{
    if(active&&auth?.currentUser?.uid===uid&&auth.currentUser.emailVerified===true)onChange(new Map(snapshot.docs.map(d=>[d.id,d.data()])));
  },error=>{if(active&&auth?.currentUser?.uid===uid)onError(error);});
  return ()=>{active=false;off();};
}
export async function saveWorkBibliography(uid,workId,input){
  if(auth?.currentUser?.uid!==uid||auth.currentUser.emailVerified!==true)throw new Error("verified-owner-required");
  const value=normalizeWorkBibliography(input);
  await setDoc(doc(requiredDb(),"users",noteDocumentId(uid),"workBibliographies",noteDocumentId(workId)),{...value,updatedAt:serverTimestamp()});
  return value;
}
export async function getLibraryWork(uid, workId) {
  const snapshot = await getDoc(doc(requiredDb(), "users", uid, "library", workId));
  return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
}

export async function deleteLibraryWork(uid, workId) {
  await deleteDoc(
    doc(requiredDb(), "users", uid, "library", workId)
  );
}

export function subscribeLibrary(uid, callback) {
  const ref = query(
    userCollection(uid, "library"),
    orderBy("updatedAt", "desc")
  );

  return onSnapshot(ref, snapshot => {
    callback(
      snapshot.docs.map(item => ({
        id: item.id,
        ...item.data()
      }))
    );
  });
}

export async function getProjectWorkAssignments(uid, workId, projects) {
  // Reads a single work document per project; never queries public data.
  const entries = await Promise.all(
    (projects || []).map(async project => {
      const snapshot = await getDoc(projectWorkRef(uid, project.id, workId));
      return snapshot.exists()
        ? [project.id, { id: snapshot.id, ...snapshot.data() }]
        : null;
    })
  );
  return new Map(entries.filter(Boolean));
}

export async function attachWorkToProject(
  uid,
  projectId,
  work,
  {
    subprojectId = ""
  } = {}
) {
  const normalized = normalizeWork(work, {
    origin: work?.origin || "public-engine",
    privateOnly: Boolean(work?.privateOnly)
  });

  await setDoc(
    projectWorkRef(uid, projectId, normalized.id),
    {
      ...normalized,
      subprojectId: compactText(subprojectId, 200),
      addedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );

  await updateDoc(projectRef(uid, projectId), {
    updatedAt: serverTimestamp()
  });

  return normalized;
}

const PROJECT_WORK_CARD_STYLES = new Set([
  "default",
  "protrepsis",
  "sincronia",
  "quadripartita",
  "thesis",
  "author-archive"
]);

export async function updateProjectWorkPresentation(
  uid,
  projectId,
  workId,
  {
    cardStyle = "default"
  } = {}
) {
  const style = PROJECT_WORK_CARD_STYLES.has(cardStyle)
    ? cardStyle
    : "default";

  await updateDoc(
    projectWorkRef(uid, projectId, workId),
    {
      cardStyle: style,
      presentationUpdatedAt: serverTimestamp()
    }
  );

  await updateDoc(projectRef(uid, projectId), {
    updatedAt: serverTimestamp()
  });

  return style;
}

export async function detachWorkFromProject(uid, projectId, workId) {
  await deleteDoc(projectWorkRef(uid, projectId, workId));
  await updateDoc(projectRef(uid, projectId), {
    updatedAt: serverTimestamp()
  });
}

export function subscribeProjectWorks(uid, projectId, callback) {
  const ref = query(
    collection(
      requiredDb(),
      "users",
      uid,
      "projects",
      projectId,
      "works"
    ),
    orderBy("updatedAt", "desc")
  );

  return onSnapshot(ref, snapshot => {
    callback(
      snapshot.docs.map(item => ({
        id: item.id,
        ...item.data()
      }))
    );
  });
}

/** Reads one private author assignment per project; no public corpus queries. */
export async function getProjectAuthorAssignments(uid, authorId, projects) {
  const entries = await Promise.all(
    (projects || []).map(async project => {
      const snapshot = await getDoc(projectAuthorRef(uid, project.id, authorId));
      return snapshot.exists()
        ? [project.id, { id: snapshot.id, ...snapshot.data() }]
        : null;
    })
  );
  return new Map(entries.filter(Boolean));
}

export async function attachAuthorToProject(
  uid,
  projectId,
  author,
  {
    subprojectId = ""
  } = {}
) {
  const name = compactText(
    author?.name || author?.displayName,
    300
  );
  const isSavedAuthorId =
    /^author-[a-z0-9-]+$/i.test(String(author?.id || ""));
  const sourceId = compactText(
    author?.sourceId || (isSavedAuthorId ? "" : author?.id),
    500
  );
  const orcid = compactText(author?.orcid, 120);
  // Preserve the canonical savedAuthors ID when assigning a saved author.
  // Rehashing an already normalized author ID would orphan project links,
  // especially for authors that do not have an ORCID or source identifier.
  const id = isSavedAuthorId
    ? String(author.id)
    : stableDocumentId("author", orcid || sourceId || name);

  const normalized = {
    id,
    name,
    sourceId,
    orcid,
    biography: compactText(author?.biography, 4000),
    wikipediaUrl: normalizeUrl(author?.wikipediaUrl),
    alternateNames: Array.from(
      new Set(
        (author?.alternateNames || [])
          .map(item => compactText(item, 300))
          .filter(Boolean)
      )
    ).slice(0, 40),
    sourceType: compactText(author?.sourceType, 120),
    sourcePage: compactText(author?.sourcePage, 1200),
    subprojectId: compactText(subprojectId, 200)
  };

  await setDoc(
    projectAuthorRef(uid, projectId, id),
    {
      ...normalized,
      addedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );

  await updateDoc(projectRef(uid, projectId), {
    updatedAt: serverTimestamp()
  });

  return normalized;
}

export async function detachAuthorFromProject(
  uid,
  projectId,
  authorId
) {
  await deleteDoc(projectAuthorRef(uid, projectId, authorId));
  await updateDoc(projectRef(uid, projectId), {
    updatedAt: serverTimestamp()
  });
}

export function subscribeProjectAuthors(uid, projectId, callback) {
  const ref = query(
    collection(
      requiredDb(),
      "users",
      uid,
      "projects",
      projectId,
      "authors"
    ),
    orderBy("updatedAt", "desc")
  );

  return onSnapshot(ref, snapshot => {
    callback(
      snapshot.docs.map(item => ({
        id: item.id,
        ...item.data()
      }))
    );
  });
}

export async function saveAuthorIdentityDecision(
  uid,
  {
    leftName,
    rightName,
    same,
    canonicalName = ""
  }
) {
  const id = authorIdentityDecisionId(leftName, rightName);
  const ref = doc(
    requiredDb(),
    "users",
    uid,
    "authorIdentityDecisions",
    id
  );

  await setDoc(
    ref,
    {
      id,
      leftName: compactText(leftName, 300),
      rightName: compactText(rightName, 300),
      leftNormalized: normalizedIdentityName(leftName),
      rightNormalized: normalizedIdentityName(rightName),
      same: Boolean(same),
      canonicalName: compactText(canonicalName, 300),
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );

  return id;
}

// Commit a manual multi-author decision atomically, using the existing private ledger.
export async function saveAuthorIdentityDecisions(uid, decisions) {
  if (!Array.isArray(decisions) || !decisions.length || decisions.length > 450) {
    throw new Error("invalid-identity-decisions");
  }
  const database = requiredDb();
  // Load the batch API only when the user confirms a manual merge.
  const { writeBatch } = await import("https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js");
  const batch = writeBatch(database);
  for (const { leftName, rightName, same, canonicalName = "" } of decisions) {
    const id = authorIdentityDecisionId(leftName, rightName);
    batch.set(doc(database, "users", uid, "authorIdentityDecisions", id), {
      id,
      leftName: compactText(leftName, 300),
      rightName: compactText(rightName, 300),
      leftNormalized: normalizedIdentityName(leftName),
      rightNormalized: normalizedIdentityName(rightName),
      same: Boolean(same),
      canonicalName: compactText(canonicalName, 300),
      updatedAt: serverTimestamp()
    }, { merge: true });
  }
  await batch.commit();
}

export function subscribeAuthorIdentityDecisions(uid, callback) {
  const ref = query(
    userCollection(uid, "authorIdentityDecisions"),
    orderBy("updatedAt", "desc")
  );

  return onSnapshot(ref, snapshot => {
    callback(
      snapshot.docs.map(item => ({
        id: item.id,
        ...item.data()
      }))
    );
  });
}

/** One canonical savedAuthors document, reused by any number of projects. */
export function normalizeSavedAuthor(author) {
  const name = compactText(
    author?.displayName || author?.name,
    300
  );
  const storedId = /^author-[a-z0-9-]+$/i.test(String(author?.id || ""))
    ? String(author.id) : "";
  const sourceId = compactText(
    author?.sourceId || (storedId ? "" : author?.id),
    500
  );
  const id = storedId || stableDocumentId(
    "author",
    author?.orcid || sourceId || name
  );

  return {
    id,
    name,
    sourceId,
    orcid: compactText(author?.orcid, 120),
    biography: compactText(author?.biography, 4000),
    wikipediaUrl: normalizeUrl(author?.wikipediaUrl),
    alternateNames: Array.from(
      new Set(
        (author?.alternateNames || [])
          .map(item => compactText(item, 300))
          .filter(Boolean)
      )
    ).slice(0, 40),
    sourceType: compactText(author?.sourceType, 120),
    sourcePage: compactText(author?.sourcePage, 1200)
  };
}

export async function saveAuthor(uid, author) {
  const normalized = normalizeSavedAuthor(author);

  await setDoc(
    doc(requiredDb(), "users", uid, "savedAuthors", normalized.id),
    {
      ...normalized,
      savedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );

  return normalized.id;
}

export async function getSavedAuthor(uid, authorId) {
  const snapshot = await getDoc(
    doc(requiredDb(), "users", uid, "savedAuthors", authorId)
  );
  return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
}

export async function deleteSavedAuthor(uid, authorId) {
  await deleteDoc(
    doc(requiredDb(), "users", uid, "savedAuthors", authorId)
  );
}

export function subscribeSavedAuthors(uid, callback) {
  const ref = query(
    userCollection(uid, "savedAuthors"),
    orderBy("updatedAt", "desc")
  );

  return onSnapshot(ref, snapshot => {
    callback(
      snapshot.docs.map(item => ({
        id: item.id,
        ...item.data()
      }))
    );
  });
}
