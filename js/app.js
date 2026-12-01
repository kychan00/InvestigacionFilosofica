import { classicalAuthority, localizeClassicalAuthor } from "../src/core/classical-author-aliases.js?v=1";
import { sanitizeAuthorOrcid, rejectedAuthorOrcid, removeRejectedWorkOrcid } from "../src/core/author-orcid-guard.js?v=1";
import {
  UDEG_LOGIN_URL
} from "../src/data/institutional-sources.js";

import {
  buildInstitutionalLinks
} from "../src/core/institutional-links.js";
import { protrepsisOriginalRecordUrl } from "../src/core/protrepsis-original-link.js?v=20261130-v1";
import { buildDialnetSearchUrl } from "../src/core/dialnet-search.js?v=20261130-all-types-v1";
import { publicDialnetSession } from "../src/core/dialnet-session.js?v=20261130-all-types-v1";
import { publicDialnetRelease } from "../src/core/dialnet-release.js?v=20261130-all-types-v1";

import {
  effectiveLanguage
} from "../src/core/language.js";

import {
  recordRequestFromLocation,
  findExactRecordForDeepLink,
  restoreSavedPublicRecord
} from "./record-deeplink.js?v=20261127-saved-record-v1";

import {
  searchPhilosophy,
  searchMorePhilosophy
} from "../src/core/search-engine.js?v=20261112-orcid-production-v2";

import {
  explainResult
} from "../src/core/explain.js";

import {
  resultIdentityKey
} from "../src/core/merge-results.js?v=20261109-global-work-dedup-v3";

import {
  parseQuery
} from "../src/core/parser.js";

import {
  checkPublicSemanticHealth,
  searchPublicSemantic
} from "../src/core/semantic-api.js";

import {
  augmentWithAuthorResolution,
  buildExclusiveAuthorResponse,
  enrichResultsWithRemoteAuthors,
  resolveRemoteAuthor,
  resolveRemoteAuthors,
  resolveRemoteAuthorCandidate
} from "../src/core/remote-author-resolution.js?v=20261127-classical-v1";

import {
  summarizeAuthorCorpus
} from "../src/core/author-page.js?v=20261029-author-reliability-v1";

import { createAuthorPortraitSession } from "./author-portrait-session.js?v=20261127-siva-v7";

import { mountAuthorTimeline } from "../src/core/author-timeline-ui.js?v=20261201-history-attribution-07d-v1";
import {
  authorOrcidUrl, normalizedAuthorOrcid, authorWorkSources,
  workHasAuthorOrcidEvidence
} from "../src/core/author-provenance.js?v=20261112-author-orcid-v1";

import { discoverAuthorArchive } from "../src/core/author-deep-discovery.js?v=20261127-classical-v1";
import { findSnapshotAuthorIdentity } from "../src/core/author-identity-lookup.js?v=20261127-classical-v1";
import { findCuratedAuthorIdentity } from "../src/core/author-curated-identities.js?v=20261101-curated-author-v1";
import {createHistoricalArchiveReview,historicalWorkCollaboration,summarizeHistoricalCollaborations} from "../src/core/author-historical-attribution.js?v=20261201-history-attribution-07d-v1";

import {
  resolveFederatedAuthor
} from "../src/core/crossref-author-fallback.js?v=20261119-archive-abbrev-v1";

import {
  openAuthorDestination,
  shouldHandleAuthorLinkClick
} from "../src/core/author-navigation.js?v=20261029-mobile-author-links-v1";

import {
  combineSemanticWithFederated
} from "../src/core/semantic-federation.js";

import {
  isQwen3BrowserQ8OptIn,
  rerankTopKByQwen3BrowserQ8,
  selectQwen3BrowserQ8Candidates
} from "../src/ai/qwen3-browser-q8-contract.js";

import {
  hasVerifiedAuthHint,
  markVerifiedAuthHint
} from "./auth-session-hint.js";

import { workSaveKey } from "./work-save-identity.js";
import { authorSaveKey } from "./author-save-identity.js";
import { createSearchResultAutoScroll } from "./search-result-auto-scroll.js";
import { reconcileResultMarkup } from "./result-card-reconcile.js?v=20261130-v1";


function bookmarkSaveSvg() {
  return `
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path
        class="save-bookmark-shape"
        d="M7 4.75c0-.97.78-1.75 1.75-1.75h6.5C16.22 3 17 3.78 17 4.75V21l-5-3.35L7 21V4.75Z"
      ></path>
    </svg>
  `;
}

function renderWorkSaveControl(item, labeled = false) {
  if (!hasVerifiedAuthHint()) return "";

  return `
    <button
      type="button"
      class="research-save-button research-save-icon${labeled ? " detail-save-button" : ""}"
      data-save-work-id="${escapeHtml(recordId(item))}"
      data-save-work-key="${escapeHtml(workSaveKey(item))}"
      data-save-icon
      aria-label="Guardar obra en mi biblioteca"
      aria-pressed="false"
      title="Guardar en mi biblioteca"
    >
      ${bookmarkSaveSvg()}
      ${labeled ? '<span class="detail-save-label"><span class="detail-save-idle">Guardar obra</span><span class="detail-save-active">Obra guardada</span></span>' : ""}
    </button>
  `;
}

function renderAuthorSaveControl(index = null, author = null, labeled = false) {
  if (!hasVerifiedAuthHint()) return "";

  const indexAttribute =
    Number.isInteger(index)
      ? ` data-save-author-index="${index}"`
      : "";

  return `
    <button
      type="button"
      class="author-save-button author-save-icon${labeled ? " detail-save-button" : ""}"
      data-save-author
      data-save-author-key="${escapeHtml(authorSaveKey(author))}"
      data-save-icon
      aria-pressed="false"
      ${indexAttribute}
      aria-label="Guardar autor"
      title="Guardar autor"
    >
      ${bookmarkSaveSvg()}
      ${labeled ? '<span class="detail-save-label"><span class="detail-save-idle">Guardar autor</span><span class="detail-save-active">Autor guardado</span></span>' : ""}
    </button>
  `;
}

function authorForSave(author) {
  if (typeof author === "string") return {name: author, displayName: author};
  if (!author) return null;
  const name = String(author.displayName || author.name || author.sourceName || "").trim();
  if (!name) return null;
  return {...author, name, displayName: name,
    sourceId: author.sourceId || author.openalexId || author.id || "",
    orcid: author.orcid || author.orcidId || "",
    alternateNames: author.alternateNames || author.aliases || []};
}

function renderRecordSaveActions(work, authors) {
  if (!hasVerifiedAuthHint()) return "";
  return `<section class="detail-save-actions record-save-actions" aria-label="Guardar en mi espacio personal">
    <div class="detail-save-heading"><span>MI ESPACIO PERSONAL</span><small>Guarde la obra o sus autores en su biblioteca y proyectos.</small></div>
    <div class="detail-save-work">${renderWorkSaveControl(work, true)}</div>
    ${authors.length ? `<div class="detail-save-authors">${authors.map((author,index) => `
      <div class="detail-save-author-row"><span class="detail-save-author-name">${escapeHtml(author.name)}</span>
        ${renderAuthorSaveControl(index, author, true)}</div>`).join("")}</div>` : ""}
  </section>`;
}

const form =
  document.querySelector(
    "#search-form"
  );

const input =
  document.querySelector(
    "#search-input"
  );

const button =
  form.querySelector(
    "button"
  );

const status =
  document.querySelector(
    "#status"
  );

const searchModeButtons =
  document.querySelectorAll(
    "[data-search-mode]"
  );

const searchModeNote =
  document.querySelector(
    "#search-mode-note"
  );

const searchEngineIndicator =
  document.querySelector(
    "#search-engine-indicator"
  );

const semanticAvailabilityText =
  document.querySelector(
    "#semantic-availability-text"
  );

const activeEngineText =
  document.querySelector(
    "#active-engine-text"
  );

const qwen3Experiment =
  document.querySelector(
    "#qwen3-experiment"
  );

const qwen3Start =
  document.querySelector(
    "#qwen3-start"
  );

const qwen3Cancel =
  document.querySelector(
    "#qwen3-cancel"
  );

const qwen3Progress =
  document.querySelector(
    "#qwen3-progress"
  );

const resultsEl =
  document.querySelector(
    "#results"
  );

const researchWorkspace =
  document.querySelector(
    "#research-workspace"
  );

const searchResultAutoScroll = createSearchResultAutoScroll({ results: resultsEl });

const interpretationEl =
  document.querySelector(
    "#interpretation"
  );

const authorIdentityEl =
  document.querySelector(
    "#author-identity"
  );

const statsEl =
  document.querySelector(
    "#stats"
  );

const filtersEl =
  document.querySelector(
    "#filters"
  );

const recordModal =
  document.querySelector(
    "#record-modal"
  );

const recordModalContent =
  document.querySelector(
    "#record-modal-content"
  );


const udegModal =
  document.querySelector(
    "#udeg-modal"
  );

const udegModalContent =
  document.querySelector(
    "#udeg-modal-content"
  );


let philosophyMap = null;
let currentController = null;
let currentParsed = null;
let currentResults = [];
let currentResponse = null;

let visibleLimit = 20;
let currentFilteredResults = [];
let authorSourceSearch = null;
let authorTimelineState = {
  unit: "year",
  timelineLimit: 4
};
let authorArchiveLoading = false;
let authorArchiveNotice = "";
let authorArchiveSources = [];
let authorArchiveOrcidSummary = null;
let authorArchiveOrcidProfile = null;
const authorPortraitSession = createAuthorPortraitSession();
window.addEventListener("pagehide", () => authorPortraitSession.close());
window.addEventListener("pageshow", event => {
  if (event.persisted && currentResponse?.authorOnly === true && document.body.classList.contains("author-view")) {
    void authorPortraitSession.open(currentResponse.authorResolution?.author, document.querySelector(".siva-author-portrait-slot"), currentResponse.results || []);
  }
});
let authorWorkBrowserState = {
  query: "",
  letter: "",
  language: ""
};

const qwen3OptIn =
  isQwen3BrowserQ8OptIn(
    window.location.search
  );

let qwen3Controller = null;
let qwen3ScorerPromise = null;
let currentQwen3Order = null;
let currentSearchQuery = "";
let selectedSearchMode =
  "federated";

let semanticAvailability =
  "checking";
let semanticDocumentCount =
  null;
let semanticAvailabilityCheckedAt =
  0;
let activeEngine = {
  mode:
    "federated",
  phase:
    "selected",
  fallback:
    false
};


const RESEARCH_ATLAS_RESPONSE_EVENT =
  "research-atlas:search-response";

const RESEARCH_ATLAS_RESET_EVENT =
  "research-atlas:reset";

const RESEARCH_ATLAS_FILTER_EVENT =
  "research-atlas:filter-results";

const RESEARCH_ATLAS_OPEN_RECORD_EVENT =
  "research-atlas:open-record";

const RESEARCH_ATLAS_TOPOLOGY_READY_EVENT =
  "research-atlas:topology-ready";

let researchAtlasRequestSequence = 0;


function resetResearchAtlas(
  query
) {
  window.dispatchEvent(
    new CustomEvent(
      RESEARCH_ATLAS_RESET_EVENT,
      {
        detail: {
          query:
            String(
              query ||
              ""
            ).trim()
        }
      }
    )
  );
}


function publishResearchAtlasResponse(
  response,
  phase =
    "complete",
  {
    requestId = null,
    reason = null
  } = {}
) {
  if (
    !response ||
    !Array.isArray(
      response.results
    )
  ) {
    return null;
  }

  const semantic =
    response.searchMode ===
      "semantic" ||
    response.searchMode ===
      "semantic-service" ||
    activeEngine.mode ===
      "semantic";

  window.dispatchEvent(
    new CustomEvent(
      RESEARCH_ATLAS_RESPONSE_EVENT,
      {
        detail: {
          response,
          phase,
          requestId,
          reason,
          searchMode:
            semantic
              ? "semantic-service"
              : "traditional"
        }
      }
    )
  );

  return requestId;
}

function nextResearchAtlasRequestId(
  reason = "update"
) {
  researchAtlasRequestSequence += 1;

  return [
    reason,
    Date.now(),
    researchAtlasRequestSequence
  ].join(":");
}

function waitForResearchAtlasTopology(
  requestId,
  {
    timeoutMs = 120000
  } = {}
) {
  return new Promise(resolve => {
    let settled = false;

    const finish = value => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      window.removeEventListener(
        RESEARCH_ATLAS_TOPOLOGY_READY_EVENT,
        onReady
      );
      resolve(value);
    };

    const onReady = event => {
      if (
        event.detail?.requestId !==
        requestId
      ) {
        return;
      }

      finish({
        status: "ready",
        ...event.detail
      });
    };

    const timeout =
      window.setTimeout(
        () => {
          finish({
            status: "timeout",
            requestId
          });
        },
        timeoutMs
      );

    window.addEventListener(
      RESEARCH_ATLAS_TOPOLOGY_READY_EVENT,
      onReady
    );
  });
}

function setFetchMoreButtonsState(
  label,
  disabled = true
) {
  document
    .querySelectorAll(
      ".fetch-more"
    )
    .forEach(button => {
      button.disabled = disabled;
      button.textContent = label;
    });
}


function publishResearchAtlasFilter() {
  if (
    !currentResponse ||
    !Array.isArray(
      currentFilteredResults
    )
  ) {
    return;
  }

  window.dispatchEvent(
    new CustomEvent(
      RESEARCH_ATLAS_FILTER_EVENT,
      {
        detail: {
          visibleIdentityKeys:
            currentFilteredResults.map(
              result =>
                resultIdentityKey(
                  result
                )
            ),
          visibleCount:
            currentFilteredResults.length,
          totalCount:
            currentResults.length
        }
      }
    )
  );
}


function resolveAuthorForQuery(
  query,
  signal
) {
  const parsed = parseQuery(
    query,
    philosophyMap
  );

  return resolveRemoteAuthors(
    query,
    {
      signal,
      canonicalNames:
        (parsed.philosophers || [])
          .map(item => item.name)
    }
  );
}


function renderSearchEngineIndicator() {
  searchEngineIndicator.dataset
    .semanticStatus =
      semanticAvailability;

  if (
    semanticAvailability ===
    "available"
  ) {
    semanticAvailabilityText
      .textContent =
        `Semántica disponible · ${Number(
          semanticDocumentCount
        ).toLocaleString("es-MX")} docs`;
  } else if (
    semanticAvailability ===
    "unavailable"
  ) {
    semanticAvailabilityText
      .textContent =
        "Semántica no disponible";
  } else {
    semanticAvailabilityText
      .textContent =
        "Comprobando búsqueda semántica…";
  }

  const engineLabel =
    activeEngine.mode ===
    "semantic"
      ? "semántico por servicio"
      : "tradicional";

  const phaseLabel = {
    selected:
      "Motor seleccionado",
    working:
      "Motor activo",
    completed:
      "Motor usado"
  }[activeEngine.phase] ||
    "Motor seleccionado";

  activeEngineText.textContent =
    `${phaseLabel}: ${engineLabel}` +
    (
      activeEngine.fallback
        ? " · respaldo automático"
        : ""
    );
}


function setActiveEngine(
  mode,
  phase,
  {
    fallback = false,
    backend = null
  } = {}
) {
  activeEngine = {
    mode:
      mode === "semantic"
        ? "semantic"
        : "federated",
    phase,
    fallback,
    backend
  };

  renderSearchEngineIndicator();
}


async function refreshSemanticAvailability(
  {
    force = false
  } = {}
) {
  const now =
    Date.now();

  if (
    !force &&
    now -
      semanticAvailabilityCheckedAt <
      30000
  ) {
    return;
  }

  semanticAvailability =
    "checking";
  renderSearchEngineIndicator();

  const controller =
    new AbortController();

  const timeout =
    window.setTimeout(
      () => {
        controller.abort();
      },
      3500
    );

  try {
    const health =
      await checkPublicSemanticHealth({
        signal:
          controller.signal
      });

    semanticAvailability =
      "available";
    semanticDocumentCount =
      health.documents;
  } catch {
    semanticAvailability =
      "unavailable";
    semanticDocumentCount =
      null;
  } finally {
    window.clearTimeout(
      timeout
    );

    semanticAvailabilityCheckedAt =
      Date.now();

    renderSearchEngineIndicator();
  }
}


async function loadMap() {
  const response =
    await fetch(
      "./src/data/philosophy-map.json"
    );

  if (!response.ok) {
    throw new Error(
      "No pude cargar philosophy-map.json"
    );
  }

  return response.json();
}


function escapeHtml(value) {
  return String(
    value ?? ""
  )
    .replaceAll(
      "&",
      "&amp;"
    )
    .replaceAll(
      "<",
      "&lt;"
    )
    .replaceAll(
      ">",
      "&gt;"
    )
    .replaceAll(
      '"',
      "&quot;"
    )
    .replaceAll(
      "'",
      "&#039;"
    );
}


function renderInterpretation(
  response
) {
  const parsed =
    response.parsed || {};

  const items = [];


  if (
    response.authorResolution?.status ===
    "resolved"
  ) {
    items.push(
      `Autor identificado: ${response.authorResolution.author.displayName}`
    );
  }

  if (
    response.authorResolution?.status ===
    "multiple"
  ) {
    for (
      const identity of
      response.authorResolution.identities || []
    ) {
      if (identity.status === "resolved") {
        items.push(
          `Autor identificado: ${identity.author.displayName}`
        );
      }
    }
  }


  for (
    const philosopher of
    parsed.philosophers || []
  ) {
    items.push(
      `Filósofo: ${philosopher.name}`
    );
  }


  for (
    const concept of
    parsed.concepts || []
  ) {
    items.push(
      `Concepto: ${
        concept.name_es ||
        concept.name_en ||
        concept.id
      }`
    );
  }


  for (
    const work of
    parsed.works || []
  ) {
    items.push(
      `Obra: ${work.canonicalTitle}`
    );
  }


  for (
    const area of
    parsed.areas || []
  ) {
    if (
      area.confidence < 0.40
    ) {
      continue;
    }

    items.push(
      `${
        area.name_es ||
        area.name_en ||
        area.id
      } ${
        Math.round(
          area.confidence *
          100
        )
      }%`
    );
  }


  if (!items.length) {
    interpretationEl
      .classList
      .add("hidden");

    return;
  }


  interpretationEl.innerHTML = `
    <h2>
      Interpretación de la consulta
    </h2>

    <div class="chips">
      ${items
        .map(
          item =>
            `<span class="chip">${
              escapeHtml(item)
            }</span>`
        )
        .join("")}
    </div>
  `;


  interpretationEl
    .classList
    .remove("hidden");
}


function renderStats(
  response
) {
  const stats =
    response.stats;


  if (
    response.searchMode ===
    "semantic"
  ) {
    statsEl.innerHTML = `
      <h2>
        Resumen semántico
      </h2>

      <div class="stat-grid">

        <div class="stat">
          <strong>
            ${stats.unique}
          </strong>
          resultados
        </div>

        <div class="stat">
          <strong>
            ${response.semantic.candidateCount || "—"}
          </strong>
          candidatos comparados
        </div>

        <div class="stat">
          <strong>
            451.823
          </strong>
          documentos indexados
        </div>

        <div class="stat">
          <strong>
            No
          </strong>
          reranker aplicado
        </div>

      </div>
    `;


    statsEl
      .classList
      .remove("hidden");

    return;
  }


  statsEl.innerHTML = `
    <h2>
      Resumen
    </h2>

    <div class="stat-grid">

      <div class="stat">
        <strong>
          ${stats.unique}
        </strong>
        resultados
      </div>

      <div class="stat">
        <strong>
          ${stats.merged}
        </strong>
        apariciones fusionadas
      </div>

      <div class="stat">
        <strong>
          ${stats.multiProvider}
        </strong>
        multi-proveedor
      </div>

      <div class="stat">
        <strong>
          ${
            Object.keys(
              stats.providers
            ).length
          }
        </strong>
        fuentes
      </div>

    </div>
  `;


  statsEl
    .classList
    .remove("hidden");
}


function originalSourceAvailability(
  item
) {
  const direct =
    item.sourceAvailability;

  if (
    [
      "original-page-unavailable",
      "original-page-archived-only"
    ].includes(
      direct?.status
    )
  ) {
    return direct;
  }

  return (
    (item.sourceRecords || [])
      .map(
        source =>
          source?.accessStatus
      )
      .find(
        status =>
          [
            "original-page-unavailable",
            "original-page-archived-only"
          ].includes(
            status?.status
          )
      ) ||
    null
  );
}


function originalSourceUnavailable(
  item
) {
  return Boolean(
    originalSourceAvailability(
      item
    )
  );
}


function canonicalSourceUnavailable(
  item
) {
  const status =
    originalSourceAvailability(
      item
    );

  if (
    !status ||
    !item.urls?.canonical ||
    !status.originalUrl
  ) {
    return false;
  }

  return (
    String(
      item.urls.canonical
    ) ===
    String(
      status.originalUrl
    )
  );
}


function originalSourceStatusLabel(
  item
) {
  const availability =
    originalSourceAvailability(
      item
    );

  if (
    availability?.status ===
    "original-page-archived-only"
  ) {
    return (
      "Página original no disponible al verificar"
      + " · copia archivada localizada"
    );
  }

  if (
    availability?.status ===
    "original-page-unavailable"
  ) {
    return (
      "Página original no disponible al verificar"
    );
  }

  return "";
}


function resultUrl(item) {
  const canonicalUnavailable =
    canonicalSourceUnavailable(
      item
    );

  return (
    item.urls?.openAccess ||
    item.urls?.doi ||
    (
      canonicalUnavailable
        ? null
        : item.urls?.canonical
    ) ||
    item.urls?.reference ||
    item.urls?.landing ||
    item.url ||
    null
  );
}


function renderSemanticExplanation(
  item
) {
  const score =
    Number.isFinite(
      item.semanticScore
    )
      ? item.semanticScore
        .toFixed(4)
      : "—";

  return `
    <details class="explanation">

      <summary>
        ¿Por qué aparece este resultado?
      </summary>

      <div class="explanation-body">

        <div class="explanation-score">
          <strong>
            ${item.relevanceScore}/100
          </strong>

          <span>
            Similitud semántica
          </span>
        </div>

        <div class="reason-block">
          <h3>
            Recuperación sobre corpus propio
          </h3>

          <ul>
            <li>
              El motor semántico comparó el sentido de la consulta con el contenido normalizado del documento.
            </li>

            <li>
              El resultado quedó entre las obras con mayor cercanía de significado.
            </li>

            <li>
              Índice de similitud normalizado: ${escapeHtml(score)}. No es una probabilidad ni un juicio humano de relevancia.
            </li>

            <li>
              Esta señal sólo ayuda a ordenar y relacionar obras; no sustituye la lectura del investigador.
            </li>
          </ul>
        </div>

      </div>

    </details>
  `;
}


function renderExplanation(
  item
) {
  if (item.savedRecordView) {
    return '<p class="cinematic-note">' +
      (item.legacy
        ? "Ficha del registro guardado. Los metadatos que no se conservaron originalmente no se pueden reconstruir sin verificar la fuente."
        : "Ficha del registro original conservado en su biblioteca. No se ha ejecutado una nueva búsqueda.") +
      '</p>';
  }
  if (
    item.retrievalMode ===
    "semantic"
  ) {
    return renderSemanticExplanation(
      item
    );
  }

  const explanation =
    explainResult(
      item,
      currentParsed,
      philosophyMap
    );


  const labels = {
    query:
      "Coincidencia con la consulta",

    philosophy:
      "Relevancia filosófica",

    discipline:
      "Confianza disciplinaria",

    consensus:
      "Consenso",

    bibliography:
      "Calidad bibliográfica",

    impact:
      "Impacto"
  };


  const dimensions =
    Object.entries(
      explanation.dimensions
    )
      .map(
        ([key, value]) => `
          <div class="dimension-row">

            <span>
              ${escapeHtml(labels[key])}
            </span>

            <div class="dimension-meter">
              <span
                style="width: ${Math.max(
                  0,
                  Math.min(
                    100,
                    Number(value) || 0
                  )
                )}%"
              ></span>
            </div>

            <strong>
              ${value}
            </strong>

          </div>
        `
      )
      .join("");


  const reasons =
    explanation.reasons
      .map(
        reason => `
          <li>
            ${escapeHtml(reason)}
          </li>
        `
      )
      .join("");


  const matchedQueries =
    explanation.matchedQueries
      .map(
        match => `
          <li>
            <strong>
              ${
                Number(
                  match.weight ?? 0
                ).toFixed(2)
              }
            </strong>

            ${escapeHtml(match.query)}

            ${
              match.type
                ? `
                  <span class="query-type">
                    ${escapeHtml(match.type)}
                  </span>
                `
                : ""
            }
          </li>
        `
      )
      .join("");


  return `
    <details class="explanation">

      <summary>
        ¿Por qué aparece este resultado?
      </summary>

      <div class="explanation-body">

        <div class="explanation-score">
          <strong>
            ${explanation.score}/100
          </strong>

          <span>
            ${escapeHtml(explanation.level)}
          </span>
        </div>


        <div class="dimension-list">
          ${dimensions}
        </div>


        ${
          reasons
            ? `
              <div class="reason-block">

                <h3>
                  Evidencias principales
                </h3>

                <ul>
                  ${reasons}
                </ul>

              </div>
            `
            : ""
        }


        ${
          matchedQueries
            ? `
              <div class="reason-block">

                <h3>
                  Consultas que lo encontraron
                </h3>

                <ul class="matched-query-list">
                  ${matchedQueries}
                </ul>

              </div>
            `
            : ""
        }

      </div>

    </details>
  `;
}

function recordId(item) {
  return (
    item.doi ||
    item.id ||
    item.title
  );
}


function recordTypeLabel(
  item
) {
  const type =
    String(
      item.type || ""
    )
      .toLowerCase();


  const labels = {
    "archive-text":
      "Libro / texto digitalizado",

    "journal-article":
      "Artículo académico",

    "article":
      "Artículo académico",

    "book":
      "Libro",

    "book-chapter":
      "Capítulo de libro",

    "proceedings-article":
      "Ponencia / actas",

    "dissertation":
      "Tesis",

    "posted-content":
      "Documento académico"
  };


  return (
    labels[type] ||
    item.type ||
    "Documento"
  );
}


function renderRecordAuthorLinks(
  item,
  extraClass = ""
) {
  const authors = (item?.authors || [])
    .filter(author => Boolean(author?.name));

  if (!authors.length) {
    return "";
  }

  return authors
    .map(author => `
      <a
        class="record-author-link ${escapeHtml(extraClass)}"
        href="${escapeHtml(authorWorksUrl(
          author.name,
          author
        ))}"
        target="_blank"
        rel="noopener noreferrer"
        title="Abrir en una pestaña nueva las obras de ${escapeHtml(
          author.name
        )}"
      >
        <span>${escapeHtml(author.name)}</span>
        <span class="record-author-link-arrow" aria-hidden="true">↗</span>
      </a>
    `)
    .join(
      '<span class="record-author-separator" aria-hidden="true">, </span>'
    );
}


function renderRecordAuthorLink(
  author,
  extraClass = ""
) {
  if (!author?.name) {
    return "";
  }

  return `
    <a
      class="record-author-link ${escapeHtml(extraClass)}"
      href="${escapeHtml(authorWorksUrl(
        author.name,
        author
      ))}"
      target="_blank"
      rel="noopener noreferrer"
      title="Abrir en una pestaña nueva las obras de ${escapeHtml(
        author.name
      )}"
    >
      <span>${escapeHtml(author.name)}</span>
      <span class="record-author-link-arrow" aria-hidden="true">↗</span>
    </a>
  `;
}


function recordMetadataCards(
  item
) {
  const cards = [];


  const add = (
    label,
    value
  ) => {
    if (
      value === null ||
      value === undefined ||
      value === "" ||
      value === "—"
    ) {
      return;
    }


    cards.push(`
      <div class="cinematic-meta-card">
        <span>
          ${escapeHtml(label)}
        </span>

        <strong>
          ${escapeHtml(
            String(value)
          )}
        </strong>
      </div>
    `);
  };


  const addHtml = (
    label,
    html
  ) => {
    if (!html) {
      return;
    }

    cards.push(`
      <div class="cinematic-meta-card cinematic-meta-card-authors">
        <span>
          ${escapeHtml(label)}
        </span>

        <strong class="record-author-list">
          ${html}
        </strong>
      </div>
    `);
  };


  const authorLinks =
    renderRecordAuthorLinks(
      item,
      "record-author-link-metadata"
    );


  addHtml(
    "Autores",
    authorLinks
  );


  if (item.journal) {
    add(
      "Revista / fuente",
      item.journal
    );
  }


  if (item.publisher) {
    add(
      "Editorial",
      item.publisher
    );
  }


  if (item.doi) {
    add(
      "DOI",
      item.doi
    );
  }


  if (
    item.isbn?.length
  ) {
    add(
      "ISBN",
      item.isbn.join(", ")
    );
  }


  /*
   * Metadatos específicos de
   * Internet Archive.
   */
  const archiveSource =
    (item.sourceRecords || [])
      .find(
        source =>
          source.provider ===
          "Internet Archive"
      );


  if (archiveSource) {
    add(
      "Identificador de Internet Archive",
      archiveSource.sourceId
    );


    if (
      archiveSource.downloads !==
      null &&
      archiveSource.downloads !==
      undefined
    ) {
      add(
        "Descargas",
        Number(
          archiveSource.downloads
        ).toLocaleString("es-MX")
      );
    }


    if (
      archiveSource.collections?.length
    ) {
      add(
        "Colección",
        archiveSource.collections
          .slice(0, 3)
          .join(" · ")
      );
    }
  }


  if (
    item.providers?.length
  ) {
    add(
      "Proveedores",
      item.providers.join(" · ")
    );
  }


  if (
    Number(
      item.workAppearanceCount
    ) > 1
  ) {
    add(
      "Apariciones reunidas",
      item.workAppearanceCount
    );
  }


  if (
    item.years?.length > 1
  ) {
    add(
      "Años registrados",
      item.years.join(" · ")
    );
  }


  return cards.join("");
}


function renderRecordDetails(
  item,
  saveWork = item,
  saveAuthors = (item.authors || []).map(authorForSave).filter(Boolean)
) {
  const institutionalLinks =
    buildInstitutionalLinks(
      item
    );


  const authorLinks =
    renderRecordAuthorLinks(
      item,
      "record-author-link-byline"
    );


  const firstAuthorRecord =
    item.authors?.[0] || null;


  const firstAuthor =
    firstAuthorRecord?.name ||
    "Filosofía";


  const firstAuthorLink =
    firstAuthorRecord
      ? renderRecordAuthorLink(
          firstAuthorRecord,
          "record-author-link-card"
        )
      : escapeHtml(firstAuthor);


  const authorInitial =
    firstAuthor
      .trim()
      .charAt(0)
      .toUpperCase() ||
    "Φ";


  const language =
    effectiveLanguage(
      item
    ) ||
    item.language ||
    null;


  const providers =
    (item.providers || [])
      .join(" · ");


  const sourceUnavailable =
    originalSourceUnavailable(
      item
    );


  const sourceStatusLabel =
    originalSourceStatusLabel(
      item
    );


  const archiveSource =
    (item.sourceRecords || [])
      .find(
        source =>
          source.provider ===
            "Internet Archive" &&
          source.externalDescription
      );


  const archiveDescription =
    archiveSource?.externalDescription
      ? String(
          archiveSource.externalDescription
        )
          .replace(
            /\s+/g,
            " "
          )
          .trim()
      : "";


  const archiveDescriptionDetail =
    archiveDescription.length > 320
      ? `${archiveDescription.slice(
          0,
          317
        )}…`
      : archiveDescription;


  const archiveDescriptionSection =
    archiveDescriptionDetail
      ? `
        <section class="cinematic-section">

          <div class="cinematic-section-heading">

            <span class="section-number">
              IA
            </span>

            <div>
              <span class="section-eyebrow">
                Fuente externa
              </span>

              <h3>
                Descripción en Internet Archive
              </h3>
            </div>

          </div>

          <div class="cinematic-abstract">
            ${escapeHtml(
              archiveDescriptionDetail
            )}
          </div>

          <p class="cinematic-note">
            Extracto descriptivo proporcionado por Internet Archive o por
            quien aportó el registro. Se usa como señal auxiliar de
            relevancia y contexto léxico, pero no como abstract académico.
            Consulte el registro original para leer la descripción completa.
          </p>

        </section>
      `
      : "";


  const score =
    Math.max(
      0,
      Math.min(
        100,
        Number(
          item.relevanceScore
        ) || 0
      )
    );


  const level =
    item.relevanceLevel ||
    "—";


  const levelClass =
    String(level)
      .toLowerCase()
      .replace(
        /[^a-z0-9]+/g,
        "-"
      );


  const isbn =
    item.isbn?.length
      ? item.isbn.join(", ")
      : "—";


  const topics =
    (item.topics || [])
      .map(
        topic => `
          <span class="cinematic-topic">
            ${escapeHtml(
              topic.name ||
              topic.display_name ||
              String(topic)
            )}
          </span>
        `
      )
      .join("");


  const sourceList = [...(item.sourceRecords || [])];
  // Show every catalog even when a source supplied only its provider name.
  for (const provider of authorWorkSources(item)) {
    if (!sourceList.some(record => record?.provider === provider)) {
      sourceList.push({ provider, sourceId: null });
    }
  }
  const sourceRecords =
    sourceList
      .map(
        source => `
          <li>
            <span class="provenance-source">
              ${escapeHtml(
                source.provider ||
                "Fuente"
              )}
            </span>

            ${
              source.query
                ? `
                  <span>
                    ${escapeHtml(
                      source.query
                    )}
                  </span>
                `
                : ""
            }

            ${
              source.rank
                ? `
                  <span class="provenance-rank">
                    posición ${source.rank}
                  </span>
                `
                : ""
            }
          </li>
        `
      )
      .join("");


  const accessLinks = [];


  if (
    item.urls?.openAccess
  ) {
    accessLinks.push(`
      <a
        class="cinematic-action primary"
        href="${escapeHtml(
          item.urls.openAccess
        )}"
        target="_blank"
        rel="noopener noreferrer"
      >
        <span class="action-icon">
          ↗
        </span>

        Acceso abierto
      </a>
    `);
  }


  if (
    item.doi
  ) {
    accessLinks.push(`
      <a
        class="cinematic-action"
        href="https://doi.org/${escapeHtml(
          item.doi
        )}"
        target="_blank"
        rel="noopener noreferrer"
      >
        DOI
      </a>
    `);
  }


  if (
    item.urls?.canonical &&
    !canonicalSourceUnavailable(
      item
    ) &&
    !item.urls.canonical.includes(
      "doi.org"
    )
  ) {
    accessLinks.push(`
      <a
        class="cinematic-action"
        href="${escapeHtml(
          item.urls.canonical
        )}"
        target="_blank"
        rel="noopener noreferrer"
      >
        Registro original
      </a>
    `);
  }


  if (
    (sourceUnavailable || (item.savedRecordView && !item.urls?.canonical)) &&
    item.urls?.reference
  ) {
    accessLinks.push(`
      <a
        class="cinematic-action"
        href="${escapeHtml(
          item.urls.reference
        )}"
        target="_blank"
        rel="noopener noreferrer"
      >
        Referencia bibliográfica
      </a>
    `);
  }


  const existingAccessUrls =
    new Set(
      [
        item.urls?.openAccess,
        item.urls?.canonical,
        item.urls?.reference,
        item.doi
          ? `https://doi.org/${item.doi}`
          : item.urls?.doi
      ]
        .filter(Boolean)
        .map(
          url =>
            String(url)
              .trim()
              .toLowerCase()
        )
    );


  for (
    const link of
    item.sourceLinks || []
  ) {
    if (!link?.url) {
      continue;
    }

    const normalizedUrl =
      String(link.url)
        .trim()
        .toLowerCase();

    if (
      existingAccessUrls.has(
        normalizedUrl
      )
    ) {
      continue;
    }

    existingAccessUrls.add(
      normalizedUrl
    );

    const label = [
      link.provider ||
        (
          link.kind === "doi"
            ? "DOI"
            : "Fuente"
        ),
      link.year || null
    ]
      .filter(Boolean)
      .join(" · ");

    accessLinks.push(`
      <a
        class="cinematic-action"
        href="${escapeHtml(
          link.url
        )}"
        target="_blank"
        rel="noopener noreferrer"
      >
        ${escapeHtml(label)}
      </a>
    `);
  }


  const dialnetAccess = publicDialnetSession.access(item);
  const dialnetSearchUrl = dialnetAccess.searchUrl;
  if (dialnetAccess.status === "reviewed-record" && dialnetAccess.recordUrl) {
    accessLinks.push(`
      <a class="cinematic-action dialnet-brand-link"
         href="${escapeHtml(dialnetAccess.recordUrl)}"
         target="_blank" rel="noopener noreferrer"
         title="Registro bibliográfico revisado; acceso al texto completo no comprobado">
        Registro en Dialnet ↗
      </a>
    `);
  }
  if (dialnetSearchUrl) {
    accessLinks.push(`
      <a class="cinematic-action dialnet-brand-link"
         href="${escapeHtml(dialnetSearchUrl)}"
         target="_blank" rel="noopener noreferrer"
         data-dialnet-detail-search
         title="Buscar por título y autor; coincidencia y texto completo no verificados">
        Buscar en Dialnet ↗
      </a>
    `);
  }

  const institutionalButtons =
    institutionalLinks.length
      ? `
          <button
            type="button"
            class="cinematic-institution-link udeg-open-detail"
            data-record-id="${escapeHtml(
              recordId(item)
            )}"
          >
            <span class="institution-icon">
              ⌂
            </span>

            <span>
              Abrir Biblioteca Virtual UdeG
            </span>

            <span class="institution-arrow">
              ↗
            </span>
          </button>
        `
      : "";


  return `
    <article class="record-cinematic">

      <header class="record-cinematic-hero">

        <div
          class="record-hero-symbol"
          aria-hidden="true"
        >
          Φ
        </div>


        <div class="record-hero-content">

          <div class="record-hero-kicker">

            <span
              class="record-level-pill level-${escapeHtml(
                levelClass
              )}"
            >
              ${escapeHtml(level)}
            </span>

            <span class="record-score-pill">
              ${item.savedRecordView && item.relevanceScore == null ? "Sin puntuación guardada" : score + "/100"}
            </span>

            ${
              providers
                ? `
                  <span class="record-provider-pill">
                    ${escapeHtml(
                      providers
                    )}
                  </span>
                `
                : ""
            }

          </div>


          <h2
            id="record-modal-title"
            class="record-cinematic-title"
          >
            ${escapeHtml(
              item.title ||
              "Sin título"
            )}
          </h2>


          <p class="record-cinematic-byline">
            <span class="record-cinematic-byline-authors">
              ${
                authorLinks ||
                "Autor no disponible"
              }
            </span>

            ${
              item.year
                ? `<span class="record-cinematic-byline-meta"> · ${item.year}</span>`
                : ""
            }

            ${
              item.journal
                ? `<span class="record-cinematic-byline-meta"> · ${escapeHtml(
                    item.journal
                  )}</span>`
                : ""
            }
          </p>

        </div>

      </header>

      ${renderRecordSaveActions(saveWork, saveAuthors)}

      <div class="record-cinematic-layout">

        <aside class="record-cinematic-sidebar">

          <section class="cinematic-score-card">

            <span class="score-eyebrow">
              ${
                item.retrievalMode ===
                  "semantic"
                  ? "Similitud"
                  : "Relevancia"
              }
            </span>

            <div class="cinematic-score-number">
              ${item.savedRecordView && item.relevanceScore == null ? "—" : score}
            </div>

            <div class="cinematic-score-track">
              <span
                style="width:${score}%"
              ></span>
            </div>

            <div class="score-level">
              ${item.savedRecordView ? "Registro guardado" : escapeHtml(level)}
            </div>

          </section>


          <section class="cinematic-author-card">

            <div class="author-orbit">

              <span class="author-initial">
                ${escapeHtml(
                  authorInitial
                )}
              </span>

            </div>

            <span class="author-card-caption">
              Archivo filosófico
            </span>

            <strong class="record-author-name">
              ${firstAuthorLink}
            </strong>

          </section>


          <section class="cinematic-quick-grid">

            <div>
              <span>
                Año
              </span>

              <strong>
                ${item.year ?? "—"}
              </strong>
            </div>


            <div>
              <span>
                Idioma
              </span>

              <strong>
                ${
                  language
                    ? escapeHtml(
                        languageLabel(
                          language
                        )
                      )
                    : "—"
                }
              </strong>
            </div>


            <div>
              <span>
                Tipo
              </span>

              <strong>
                ${escapeHtml(
                  recordTypeLabel(
                    item
                  )
                )}
              </strong>
            </div>


            <div>
              <span>
                Citas
              </span>

              <strong>
                ${item.citedBy ?? "—"}
              </strong>
            </div>

          </section>

        </aside>


        <main class="record-cinematic-main">

          <section class="cinematic-section">

            <div class="cinematic-section-heading">

              <span class="section-number">
                01
              </span>

              <div>
                <span class="section-eyebrow">
                  Registro
                </span>

                <h3>
                  Ficha bibliográfica
                </h3>
              </div>

            </div>


            <div class="cinematic-metadata-grid">
              ${recordMetadataCards(item)}
            </div>

          </section>


          ${
            item.abstract
              ? `
                <section class="cinematic-section">

                  <div class="cinematic-section-heading">

                    <span class="section-number">
                      02
                    </span>

                    <div>
                      <span class="section-eyebrow">
                        Lectura
                      </span>

                      <h3>
                        Resumen
                      </h3>
                    </div>

                  </div>

                  <div class="cinematic-abstract">
                    ${escapeHtml(
                      item.abstract
                    )}
                  </div>

                </section>
              `
              : ""
          }


          ${archiveDescriptionSection}


          ${
            topics
              ? `
                <section class="cinematic-section">

                  <div class="cinematic-section-heading">

                    <span class="section-number">
                      03
                    </span>

                    <div>
                      <span class="section-eyebrow">
                        Clasificación
                      </span>

                      <h3>
                        Temas
                      </h3>
                    </div>

                  </div>


                  <div class="cinematic-topics">
                    ${topics}
                  </div>

                </section>
              `
              : ""
          }


          ${
            (
              accessLinks.length ||
              sourceUnavailable
            )
              ? `
                <section class="cinematic-section">

                  <div class="cinematic-section-heading">

                    <span class="section-number">
                      04
                    </span>

                    <div>
                      <span class="section-eyebrow">
                        Documento
                      </span>

                      <h3>
                        Acceso
                      </h3>
                    </div>

                  </div>


                  ${
                    sourceUnavailable
                      ? `
                        <p class="cinematic-note">
                          ${escapeHtml(
                            sourceStatusLabel
                          )}. El registro bibliográfico se conserva
                          aunque el enlace histórico ya no responda.
                        </p>
                      `
                      : ""
                  }


                  ${
                    accessLinks.length
                      ? `
                        <div class="cinematic-actions">
                          ${accessLinks.join("")}
                        </div>
                      `
                      : ""
                  }

                </section>
              `
              : ""
          }


          ${
            institutionalButtons
              ? `
                <section class="cinematic-section institutional-cinematic">

                  <div class="cinematic-section-heading">

                    <span class="section-number">
                      05
                    </span>

                    <div>
                      <span class="section-eyebrow">
                        Colecciones licenciadas
                      </span>

                      <h3>
                        Biblioteca UdeG
                      </h3>
                    </div>

                  </div>


                  <p class="cinematic-note">
                    La búsqueda se abre en otra pestaña.
                    Si tu sesión institucional está activa,
                    el navegador reutilizará el acceso.
                  </p>


                  <div class="cinematic-institution-grid">
                    ${institutionalButtons}
                  </div>

                </section>
              `
              : ""
          }


          ${
            sourceRecords
              ? `
                <section class="cinematic-section">

                  <div class="cinematic-section-heading">

                    <span class="section-number">
                      06
                    </span>

                    <div>
                      <span class="section-eyebrow">
                        Trazabilidad
                      </span>

                      <h3>
                        Procedencia bibliográfica
                      </h3>
                    </div>

                  </div>


                  <ul class="cinematic-provenance">
                    ${sourceRecords}
                  </ul>

                </section>
              `
              : ""
          }


          <section class="cinematic-section explanation-cinematic">

            <div class="cinematic-section-heading">

              <span class="section-number">
                07
              </span>

              <div>
                <span class="section-eyebrow">
                  ${
                    item.retrievalMode ===
                      "semantic"
                      ? "Recuperación semántica"
                      : "Motor de relevancia"
                  }
                </span>

                <h3>
                  ${item.savedRecordView ? "Registro de mi biblioteca" : "Por qué aparece"}
                </h3>
              </div>

            </div>

            ${renderExplanation(item)}

          </section>

        </main>

      </div>

    </article>
  `;
}


function openRecord(
  item,
  saveWork = item
) {
  const saveAuthors = (item.authors || []).map(authorForSave).filter(Boolean);
  recordModalContent.innerHTML =
    renderRecordDetails(item, saveWork, saveAuthors);

  // Only public record details, never saved/private library items. Default off.
  const dialnetAnchor = recordModalContent.querySelector("[data-dialnet-detail-search]");
  if (publicDialnetRelease.enabled && dialnetAnchor && !item.savedRecordView && item === saveWork) {
    publicDialnetRelease.access(item).then(result => {
      if (!dialnetAnchor.isConnected || recordModal.classList.contains("hidden") ||
          result.status !== "reviewed-record" || !result.recordUrl) return;
      const link = document.createElement("a");
      link.className = "cinematic-action dialnet-brand-link";
      link.href = result.recordUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.title = "Registro bibliográfico revisado; acceso al texto completo no comprobado";
      link.textContent = "Registro en Dialnet ↗";
      dialnetAnchor.before(link);
    }).catch(() => {});
  }

  // Bind to the exact displayed record, including library deep links, rather
  // than looking up a possibly empty or unrelated search-results array.
  recordModalContent.querySelector(".record-save-actions [data-save-work-id]")
    ?.addEventListener("click", event => {
      event.stopPropagation();
      window.dispatchEvent(new CustomEvent("research-library:save-work", {
        detail: { work: saveWork, trigger: event.currentTarget }
      }));
    });
  for (const button of recordModalContent.querySelectorAll(".record-save-actions [data-save-author-index]")) {
    button.addEventListener("click", event => {
      event.stopPropagation();
      const author = saveAuthors[Number(button.dataset.saveAuthorIndex)];
      if (author) window.dispatchEvent(new CustomEvent("research-library:save-author", {
        detail: { author, trigger: button }
      }));
    });
  }

  recordModal
    .classList
    .remove("hidden");

  document.body
    .classList
    .add("modal-open");


  recordModalContent
    .querySelector(
      ".udeg-open-detail"
    )
    ?.addEventListener(
      "click",
      () => {
        closeRecord();

        openUdegPopup(
          item
        );
      }
    );
}


function closeRecord() {
  recordModal
    .classList
    .add("hidden");

  recordModalContent.innerHTML =
    "";

  document.body
    .classList
    .remove("modal-open");
}

function institutionalSourceIcon(
  id
) {
  if (
    id === "ebook-central"
  ) {
    return "▤";
  }

  if (
    id === "britannica-udeg"
  ) {
    return "B";
  }

  if (
    id === "aula"
  ) {
    return "A";
  }

  return "⌂";
}


function institutionalSourceDescription(
  id
) {
  const descriptions = {
    "udeg-summon":
      "Buscador general de la Biblioteca Virtual UdeG.",

    "ebook-central":
      "Libros electrónicos académicos disponibles mediante ProQuest.",

    "britannica-udeg":
      "Enciclopedia académica y artículos de referencia en inglés.",

    "aula":
      "Obras de consulta y contenidos de referencia en español."
  };


  return (
    descriptions[id] ||
    "Recurso disponible mediante la Biblioteca Virtual UdeG."
  );
}


function renderUdegPopup(
  item
) {
  const links =
    buildInstitutionalLinks(
      item
    );


  const authors =
    (item.authors || [])
      .map(
        author =>
          author.name
      )
      .filter(Boolean)
      .join(", ");


  const resources =
    links
      .map(
        link => `
          <a
            class="udeg-resource-card"
            href="${escapeHtml(
              link.url
            )}"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span
              class="udeg-resource-icon"
              aria-hidden="true"
            >
              ${escapeHtml(
                institutionalSourceIcon(
                  link.id
                )
              )}
            </span>

            <span class="udeg-resource-copy">
              <strong>
                ${escapeHtml(
                  link.name
                )}
              </strong>

              <span>
                ${escapeHtml(
                  institutionalSourceDescription(
                    link.id
                  )
                )}
              </span>
            </span>

            <span
              class="udeg-resource-arrow"
              aria-hidden="true"
            >
              ↗
            </span>
          </a>
        `
      )
      .join("");


  return `
    <article class="udeg-library">

      <header class="udeg-library-header">

        <div
          class="udeg-library-mark"
          aria-hidden="true"
        >
          U
        </div>

        <div>
          <span class="udeg-library-eyebrow">
            Universidad de Guadalajara
          </span>

          <h2 id="udeg-modal-title">
            Biblioteca Virtual UdeG
          </h2>

          <p>
            Buscar este documento en las
            colecciones y recursos licenciados
            de la Universidad de Guadalajara.
          </p>
        </div>

      </header>


      <section class="udeg-record-preview">

        <span>
          Documento seleccionado
        </span>

        <strong>
          ${escapeHtml(
            item.title ||
            "Sin título"
          )}
        </strong>

        ${
          authors ||
          item.year
            ? `
              <p>
                ${
                  authors
                    ? escapeHtml(
                        authors
                      )
                    : ""
                }

                ${
                  item.year
                    ? `${
                        authors
                          ? " · "
                          : ""
                      }${item.year}`
                    : ""
                }
              </p>
            `
            : ""
        }

      </section>


      <section class="udeg-resource-section">

        <div class="udeg-resource-heading">
          <span>
            Recursos disponibles
          </span>

          <strong>
            ${links.length}
          </strong>
        </div>

        <div class="udeg-resource-grid">
          ${resources}
        </div>

      </section>


      <footer class="udeg-library-footer">

        <div>
          <strong>
            ¿No ha iniciado sesión?
          </strong>

          <span>
            El acceso institucional se gestiona
            directamente en Biblioteca Virtual.
            Investigación Filosófica no recibe
            ni almacena sus credenciales.
          </span>
        </div>

        <a
          class="udeg-login-link"
          href="${escapeHtml(
            UDEG_LOGIN_URL
          )}"
          target="_blank"
          rel="noopener noreferrer"
        >
          Ingresar a Biblioteca Virtual UdeG
          <span aria-hidden="true">
            ↗
          </span>
        </a>

      </footer>

    </article>
  `;
}


function openUdegPopup(
  item
) {
  if (
    !udegModal ||
    !udegModalContent
  ) {
    return;
  }


  udegModalContent.innerHTML =
    renderUdegPopup(
      item
    );


  udegModal
    .classList
    .remove(
      "hidden"
    );


  document.body
    .classList
    .add(
      "modal-open"
    );
}


function closeUdegPopup() {
  if (
    !udegModal ||
    !udegModalContent
  ) {
    return;
  }


  udegModal
    .classList
    .add(
      "hidden"
    );


  udegModalContent.innerHTML =
    "";


  document.body
    .classList
    .remove(
      "modal-open"
    );
}


function renderWorkAggregate(
  item
) {
  const appearances =
    item.workAppearances || [];

  const sourceLinks =
    item.sourceLinks || [];

  const titleVariants =
    item.titleVariants || [];

  const appearanceCount =
    Math.max(
      Number(
        item.workAppearanceCount
      ) || 0,
      appearances.length
    );

  const isRealAggregate =
    appearanceCount > 1 ||
    titleVariants.length > 1 ||
    (item.providers || []).length > 1;

  if (!isRealAggregate) {
    return "";
  }

  const usedUrls =
    new Set();

  const rows =
    appearances
      .map(
        appearance => {
          const appearanceDoiUrl =
            appearance.doi
              ? `https://doi.org/${appearance.doi}`
              : null;

          const link =
            appearance.url ||
            appearanceDoiUrl ||
            sourceLinks.find(
              candidate =>
                (
                  !appearance.provider ||
                  candidate.provider ===
                    appearance.provider
                ) &&
                candidate.url
            )?.url ||
            null;

          if (link) {
            usedUrls.add(
              String(link)
                .trim()
                .toLowerCase()
            );
          }

          const title =
            appearance.title ||
            item.title ||
            "Sin título";

          const provider =
            appearance.provider ||
            "Fuente";

          return `
            <li class="work-appearance-item">
              <div class="work-appearance-copy">
                <span class="work-appearance-provider">
                  ${escapeHtml(
                    provider
                  )}
                </span>

                <strong>
                  ${escapeHtml(
                    title
                  )}
                </strong>

                ${appearance.year
                  ? `
                      <span class="work-appearance-year">
                        ${escapeHtml(
                          appearance.year
                        )}
                      </span>
                    `
                  : ""}
              </div>

              ${link
                ? `
                    <a
                      href="${escapeHtml(
                        link
                      )}"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Abrir fuente
                      <span aria-hidden="true">↗</span>
                    </a>
                  `
                : ""}
            </li>
          `;
        }
      )
      .join("");

  const extraLinks =
    sourceLinks
      .filter(
        link =>
          link?.url &&
          !usedUrls.has(
            String(link.url)
              .trim()
              .toLowerCase()
          )
      )
      .map(
        link => `
          <a
            class="work-extra-link"
            href="${escapeHtml(
              link.url
            )}"
            target="_blank"
            rel="noopener noreferrer"
          >
            ${escapeHtml(
              link.provider ||
              (
                link.kind === "doi"
                  ? "DOI"
                  : "Enlace adicional"
              )
            )}
            ${link.year
              ? ` · ${escapeHtml(
                  link.year
                )}`
              : ""}
            <span aria-hidden="true">↗</span>
          </a>
        `
      )
      .join("");

  const variantTitles =
    titleVariants.length > 1
      ? `
          <div class="work-title-variants">
            <span>
              Títulos registrados
            </span>

            <div>
              ${titleVariants
                .map(
                  title => `
                    <span>
                      ${escapeHtml(
                        title
                      )}
                    </span>
                  `
                )
                .join("")}
            </div>
          </div>
        `
      : "";

  return `
    <details class="work-aggregate">
      <summary>
        <span>
          <strong>
            ${appearanceCount || 1}
          </strong>
          ${appearanceCount === 1
            ? "registro reunido"
            : "registros / ediciones reunidos"}
        </span>

        <span>
          Ver títulos y enlaces
        </span>
      </summary>

      <div class="work-aggregate-body">
        ${variantTitles}

        ${rows
          ? `
              <ul class="work-appearance-list">
                ${rows}
              </ul>
            `
          : ""}

        ${extraLinks
          ? `
              <div class="work-extra-links">
                ${extraLinks}
              </div>
            `
          : ""}
      </div>
    </details>
  `;
}


function resultActionIcon(kind) {
  const paths = {
    record: '<path d="M4 3h11l5 5v13H4zM15 3v6h5M8 13h8M8 17h6"/>',
    atlas: '<circle cx="12" cy="12" r="3"/><circle cx="5" cy="5" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="19" r="2"/><path d="m7 7 3 3m4 4 3 3m0-10-3 3m-4 4-3 3"/>',
    external: '<path d="M13 5h6v6m0-6-9 9M19 14v5H5V5h5"/>',
    doi: '<path d="M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-2 2m3 5a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l2-2"/>',
    dialnet: '<path d="M4 4h11l5 5v11H4zM15 4v5h5M8 12h8M8 16h5"/>'
  };
  return `<svg class="result-action-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${paths[kind] || ""}</svg>`;
}

function renderResult(
  item,
  index
) {
  const institutionalLinks =
    buildInstitutionalLinks(
      item
    );


  const resultAuthors =
    (item.authors || [])
      .filter(author =>
        Boolean(author?.name)
      );


  const authors =
    resultAuthors
      .map(author => `
        <a
          class="author-work-link"
          href="${escapeHtml(authorWorksUrl(
            author.name,
            author
          ))}"
          target="_blank"
          rel="noopener noreferrer"
          title="Abrir en una pestaña nueva las obras de ${escapeHtml(
            author.name
          )}"
        >
          ${escapeHtml(author.name)}
        </a>
      `)
      .join(
        '<span class="author-separator" aria-hidden="true">, </span>'
      );


  const firstAuthor =
    item.authors?.[0]?.name ||
    "";


  const authorInitial =
    firstAuthor
      .trim()
      .charAt(0)
      .toUpperCase() ||
    "Φ";


  const atlasWorkIdentity = document.body.classList.contains("author-view") ? null : resultIdentityKey(item);
  const protrepsisOriginal = protrepsisOriginalRecordUrl(item);
  const url = protrepsisOriginal || resultUrl(item);


  const sourceUnavailable =
    originalSourceUnavailable(
      item
    );


  const sourceStatusLabel =
    originalSourceStatusLabel(
      item
    );


  const resultLinkLabel = protrepsisOriginal ? "Registro original" :
    (
      sourceUnavailable &&
      item.urls?.reference &&
      url === item.urls.reference
    )
      ? "Referencia bibliográfica"
      : "Abrir";


  const doi =
    !protrepsisOriginal && item.doi
      ? `https://doi.org/${item.doi}`
      : null;
  const dialnetSearchUrl = buildDialnetSearchUrl(item);


  const language =
    effectiveLanguage(
      item
    );


  const abstract =
    String(
      item.abstract || ""
    )
      .replace(
        /\s+/g,
        " "
      )
      .trim();


  const abstractPreview =
    abstract.length > 230
      ? `${abstract.slice(
          0,
          227
        )}…`
      : abstract;


  const authorProfileOrcid = currentResponse?.authorOnly
    ? authorOrcidUrl(currentResponse.authorResolution?.author?.orcid)
    : null;
  const hasWorkOrcidEvidence = authorProfileOrcid &&
    workHasAuthorOrcidEvidence(item, authorProfileOrcid);
  const isOrcidListed = Boolean(item.orcidRecord ||
    authorWorkSources(item).includes("ORCID"));
  const workSources = authorWorkSources(item);

  const archiveDescription =
    (item.sourceRecords || [])
      .find(
        source =>
          source.provider ===
            "Internet Archive" &&
          source.externalDescription
      )
      ?.externalDescription;


  const archiveDescriptionText =
    String(
      archiveDescription || ""
    )
      .replace(
        /\s+/g,
        " "
      )
      .trim();


  const archiveDescriptionPreview =
    archiveDescriptionText.length > 230
      ? `${archiveDescriptionText.slice(
          0,
          227
        )}…`
      : archiveDescriptionText;


  const score =
    Math.max(
      0,
      Math.min(
        100,
        Number(
          item.relevanceScore
        ) || 0
      )
    );


  return `
    <article
      class="result-card"
      data-rank="${index + 1}"
      data-result-card-key="${escapeHtml(resultIdentityKey(item) || "")}"
    >
      ${renderWorkSaveControl(item)}

      <div
        class="result-visual"
        aria-hidden="true"
      >
        <span class="result-rank">
          ${index + 1}
        </span>

        <span class="result-initial">
          ${escapeHtml(
            authorInitial
          )}
        </span>

        <span class="result-visual-caption">
          Archivo filosófico
        </span>
      </div>


      <div class="result-content">

        <div class="result-title-row">

          <span class="relevance-pill">
            ${escapeHtml(
              item.retrievalMode ===
                "semantic"
                ? "Semántica"
                : item.retrievalMode === "orcid-registry-search"
                  ? "ORCID"
                : [
                    "author-index",
                    "author-crossref",
                    "author-orcid-crossref",
                    "author-orcid-registry",
                    "author-internet-archive",
                    "author-institutional",
                    "author-curated"
                  ].includes(
                    item.retrievalMode
                  )
                  ? "Autor"
                  : item.relevanceLevel
            )}
          </span>

          <h2>
            ${escapeHtml(
              item.title
            )}
          </h2>

        </div>


        <p class="meta">
          ${
            authors
              ? authors
              : "Autor no disponible"
          }

          ${
            item.year
              ? ` · ${item.year}`
              : ""
          }

          ${
            item.journal
              ? ` · ${escapeHtml(
                  item.journal
                )}`
              : ""
          }
        </p>


        ${
          abstractPreview
            ? `
              <p class="result-abstract">
                ${escapeHtml(
                  abstractPreview
                )}
              </p>
            `
            : archiveDescriptionPreview
              ? `
                <div class="result-external-description">
                  <span class="result-external-description-label">
                    Descripción · Internet Archive
                  </span>

                  <p class="result-abstract">
                    ${escapeHtml(
                      archiveDescriptionPreview
                    )}
                  </p>
                </div>
              `
              : ""
        }


        <div class="provider-row">

          ${workSources.length > 1
            ? `<span class="provider author-multiple-sources">Varias fuentes · ${workSources.length}</span>`
            : ""}
          ${authorProfileOrcid
            ? `<a class="provider author-work-orcid ${hasWorkOrcidEvidence ? "is-evidenced" : ""}"
                 href="${escapeHtml(authorProfileOrcid)}"
                 target="_blank" rel="noopener noreferrer"
                 title="${isOrcidListed
                   ? "Esta obra aparece en la bibliografía pública del registro ORCID del investigador."
                   : hasWorkOrcidEvidence
                     ? "El identificador ORCID aparece en metadatos bibliográficos."
                     : "ORCID del perfil, sin atribución individual confirmada para esta obra."}">
                 ${isOrcidListed ? "Registrada en ORCID"
                   : hasWorkOrcidEvidence ? "ORCID en metadatos" : "ORCID del autor"}
               </a>`
            : ""}

          ${
            workSources
              .map(
                provider => `
                  <span class="provider">
                    ${escapeHtml(
                      provider
                    )}
                  </span>
                `
              )
              .join("")
          }

          ${
            language
              ? `
                <span class="provider">
                  ${escapeHtml(
                    languageLabel(
                      language
                    )
                  )}
                </span>
              `
              : ""
          }

          ${
            sourceUnavailable
              ? `
                <span
                  class="provider source-unavailable"
                  title="${escapeHtml(
                    sourceStatusLabel
                  )}"
                >
                  ${escapeHtml(
                    sourceStatusLabel
                  )}
                </span>
              `
              : ""
          }

          ${
            item.openAccess?.isOpen
              ? `
                <span class="provider">
                  Acceso abierto
                </span>
              `
              : ""
          }

          ${item.historicalAttribution ? `<span class="provider author-attribution-review-tag" title="${escapeHtml(item.historicalAttribution.detail)}">${escapeHtml(item.historicalAttribution.label)}</span>` : ""}
          ${item.collaborationKind === "collaboration"
              ? `<span class="provider author-collaboration-tag">${item.collectiveWork ? "Obra colectiva o coordinada" : "Coautoría"} · ${item.collaborationCount} ${item.collaborationCount === 1 ? "participante" : "participantes"} como mínimo</span>`
              : item.collaborationKind === "individual"
                ? `<span class="provider author-individual-tag">Autoría individual</span>`
                : ""}

          ${
            item.presentationCollapsed
              ? `
                <span class="provider">
                  ${item.presentationMemberCount}
                  registros equivalentes
                </span>
              `
              : ""
          }

          ${
            Number(
              item.workAppearanceCount
            ) > 1
              ? `
                <span class="provider work-aggregate-pill">
                  ${item.workAppearanceCount}
                  apariciones reunidas
                </span>
              `
              : ""
          }

        </div>


        ${renderWorkAggregate(
          item
        )}


        <div class="result-links">

          <button
            type="button"
            class="record-open"
            data-record-id="${escapeHtml(
              recordId(item)
            )}"
          >
            ${resultActionIcon("record")}<span>Ver ficha</span>
          </button>

          ${atlasWorkIdentity ? `
            <button type="button"
              class="result-secondary-link result-atlas-link"
              data-research-atlas-work="${escapeHtml(atlasWorkIdentity)}"
              aria-controls="research-atlas-panel"
              title="Centrar esta obra en el Atlas de la búsqueda">
              ${resultActionIcon("atlas")}<span>Ver en atlas</span>
            </button>
          ` : ""}

          ${
            institutionalLinks.length
              ? `
                <button
                  type="button"
                  class="institutional-card-link udeg-open"
                  data-record-id="${escapeHtml(
                    recordId(item)
                  )}"
                >
                  Biblioteca Virtual UdeG
                  <span aria-hidden="true">
                    ↗
                  </span>
                </button>
              `
              : ""
          }


          ${
            url
              ? `
                <a
                  class="result-secondary-link result-open-link result-access-green"
                  href="${escapeHtml(
                    url
                  )}"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  ${resultActionIcon("external")}<span>${escapeHtml(
                    resultLinkLabel
                  )}</span>
                </a>
              `
              : ""
          }


          ${
            doi
              ? `
                <a
                  class="result-secondary-link result-doi-link"
                  href="${escapeHtml(
                    doi
                  )}"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  ${resultActionIcon("doi")}<span>DOI</span>
                </a>
              `
              : ""
          }

          ${dialnetSearchUrl ? `
            <a class="result-secondary-link result-dialnet-link dialnet-brand-link"
               href="${escapeHtml(dialnetSearchUrl)}"
               target="_blank" rel="noopener noreferrer"
               title="Buscar por título y autor; coincidencia y texto completo no verificados">
              ${resultActionIcon("dialnet")}<span>Buscar en Dialnet ↗</span>
            </a>
          ` : ""}

        </div>


        ${
          item.retrievalMode ===
            "semantic"
            ? `
              <div class="explain">
                Score semántico ${
                  Number.isFinite(
                    item.semanticScore
                  )
                    ? item.semanticScore
                      .toFixed(4)
                    : "—"
                }
                · sin reranker
                ${
                  item.presentationCollapsed
                    ? ` · identidad exacta · ${item.presentationMemberCount} registros preservados`
                    : ""
                }
              </div>
            `
            : item.semanticCompanion
              ? `
                <div class="explain">
                  Fuente académica complementaria
                  · recuperación federada
                  · sin reranker
                </div>
              `
            : item.retrievalMode === "orcid-registry-search"
              ? `
                <div class="explain">
                  Registro público ORCID
                  · obra presente en el registro
                  · ${item.orcidSearch?.authorQuery
                    ? "coincidencia de autor"
                    : "coincidencia temática"}
                </div>
              `
            : [
                "author-index",
                "author-live",
                "author-crossref",
                "author-orcid-crossref",
                "author-orcid-registry",
                "author-internet-archive",
                "author-institutional",
                "author-curated"
              ].includes(
                item.retrievalMode
              )
              ? `
                <div class="explain">
                  ${
                    item.retrievalMode ===
                      "author-index"
                      ? "Autoría directa confirmada en el corpus"
                      : item.retrievalMode === "author-curated"
                        ? `Bibliografía verificada · identidad confirmada por ${item.authorIdentity?.orcid ? "ORCID y " : ""}fuente académica o editorial`
                        : item.retrievalMode === "author-orcid-crossref"
                          ? "Publicación vinculada al ORCID del investigador en los metadatos de Crossref"
                        : item.retrievalMode === "author-orcid-registry" || item.orcidRecord
                          ? "Obra declarada en el registro ORCID público del investigador; no implica validación editorial"
                        : item.collectiveWork
                          ? "Participación registrada en obra colectiva o coordinada · metadatos bibliográficos"
                          : `Autoría asociada al nombre en ${escapeHtml(
                              item.providers?.[0] || "un catálogo federado"
                            )} · verificar identidad en casos de homonimia`
                  }
                  · identidad normalizada
                  ${
                    item.authorIdentity?.orcid
                      ? " · ORCID disponible"
                      : ""
                  }
                </div>
              `
              : `
              <div class="explain">
                A ${item.ranking?.author || 0}
                ·
                Q ${item.ranking?.query}
                ·
                P ${item.ranking?.philosophy}
                ·
                D ${item.ranking?.discipline}
                ·
                S ${item.ranking?.consensus}
                ·
                B ${item.ranking?.bibliography}
                ·
                I ${item.ranking?.impact}
              </div>
            `
        }


        ${renderExplanation(item)}

      </div>


      <aside class="score-panel">

        <div class="score">
          ${score}
        </div>

        <span>
          ${
            item.retrievalMode ===
              "semantic"
              ? "Similitud"
              : item.semanticCompanion
                ? "Fuente"
              : [
                  "author-index",
                  "author-crossref",
                  "author-orcid-crossref",
                  "author-orcid-registry",
                  "author-internet-archive",
                  "author-institutional"
                ].includes(
                  item.retrievalMode
                )
                ? "Autoría"
                : "Relevancia"
          }
        </span>

        <div class="score-meter">
          <i
            style="width:${score}%"
          ></i>
        </div>

      </aside>

    </article>
  `;
}


function uniqueSorted(
  values
) {
  return [
    ...new Set(
      values.filter(Boolean)
    )
  ].sort(
    (a, b) =>
      String(a).localeCompare(
        String(b),
        "es"
      )
  );
}


function downloadTextFile(
  filename,
  content,
  mimeType
) {
  const blob =
    new Blob(
      [content],
      {
        type: mimeType
      }
    );

  const url =
    URL.createObjectURL(
      blob
    );

  const link =
    document.createElement(
      "a"
    );

  link.href =
    url;

  link.download =
    filename;

  document.body.appendChild(
    link
  );

  link.click();

  link.remove();

  URL.revokeObjectURL(
    url
  );
}


function exportFilename(
  extension
) {
  const query =
    currentResponse?.query ||
    "resultados";

  const safe =
    normalizeFilename(
      query
    );

  return `${safe}.${extension}`;
}


function normalizeFilename(
  value
) {
  return String(value || "resultados")
    .normalize("NFD")
    .replace(
      /[\u0300-\u036f]/g,
      ""
    )
    .replace(
      /[^a-zA-Z0-9]+/g,
      "-"
    )
    .replace(
      /^-+|-+$/g,
      ""
    )
    .toLowerCase()
    || "resultados";
}


function exportJson() {
  const payload = {
    query:
      currentResponse?.query ||
      null,

    exportedAt:
      new Date()
        .toISOString(),

    count:
      currentFilteredResults.length,

    results:
      currentFilteredResults
  };


  downloadTextFile(
    exportFilename(
      "json"
    ),

    JSON.stringify(
      payload,
      null,
      2
    ),

    "application/json;charset=utf-8"
  );
}


function csvEscape(value) {
  if (
    value == null
  ) {
    return "";
  }

  const text =
    String(value);

  if (
    /[",\n]/.test(text)
  ) {
    return `"${text.replaceAll(
      '"',
      '""'
    )}"`;
  }

  return text;
}


function exportCsv() {
  const headers = [
    "title",
    "authors",
    "year",
    "type",
    "language",
    "doi",
    "isbn",
    "journal",
    "publisher",
    "citedBy",
    "openAccess",
    "providers",
    "relevanceScore",
    "relevanceLevel"
  ];


  const rows =
    currentFilteredResults
      .map(item => [
        item.title,

        (item.authors || [])
          .map(
            author =>
              author.name
          )
          .join("; "),

        item.year,

        item.type,

        item.language,

        item.doi,

        (item.isbn || [])
          .join("; "),

        item.journal,

        item.publisher,

        item.citedBy,

        item.openAccess?.isOpen
          ? "yes"
          : "no",

        (item.providers || [])
          .join("; "),

        item.relevanceScore,

        item.relevanceLevel
      ]);


  const csv = [
    headers,
    ...rows
  ]
    .map(
      row =>
        row
          .map(csvEscape)
          .join(",")
    )
    .join("\n");


  downloadTextFile(
    exportFilename(
      "csv"
    ),

    "\uFEFF" + csv,

    "text/csv;charset=utf-8"
  );
}


function bibtexKey(
  item,
  index
) {
  const author =
    item.authors?.[0]?.name
      ?.split(" ")
      .at(-1)
      || "anon";

  const year =
    item.year ||
    "nd";

  return normalizeFilename(
    `${author}-${year}-${index + 1}`
  )
    .replaceAll(
      "-",
      ""
    );
}


function bibtexEscape(
  value
) {
  return String(
    value || ""
  )
    .replaceAll(
      "{",
      "\\{"
    )
    .replaceAll(
      "}",
      "\\}"
    );
}


function exportBibtex() {
  const entries =
    currentFilteredResults
      .map(
        (item, index) => {

          const type =
            item.type === "book"
              ? "book"
              : (
                  item.type === "book-chapter"
                  ||
                  item.type === "book-chapter"
                  ||
                  item.type === "proceedings-article"
                    ? "incollection"
                    : "article"
                );


          const fields = [];


          fields.push(
            `  title = {${bibtexEscape(item.title)}}`
          );


          if (
            item.authors?.length
          ) {
            fields.push(
              `  author = {${bibtexEscape(
                item.authors
                  .map(
                    author =>
                      author.name
                  )
                  .join(" and ")
              )}}`
            );
          }


          if (item.year) {
            fields.push(
              `  year = {${item.year}}`
            );
          }


          if (item.journal) {
            fields.push(
              `  journal = {${bibtexEscape(item.journal)}}`
            );
          }


          if (item.publisher) {
            fields.push(
              `  publisher = {${bibtexEscape(item.publisher)}}`
            );
          }


          if (item.doi) {
            fields.push(
              `  doi = {${bibtexEscape(item.doi)}}`
            );
          }


          if (
            item.isbn?.length
          ) {
            fields.push(
              `  isbn = {${bibtexEscape(
                item.isbn.join(", ")
              )}}`
            );
          }


          if (
            item.urls?.canonical
          ) {
            fields.push(
              `  url = {${bibtexEscape(
                item.urls.canonical
              )}}`
            );
          }


          return `@${type}{${bibtexKey(
            item,
            index
          )},
${fields.join(",\n")}
}`;
        }
      )
      .join("\n\n");


  downloadTextFile(
    exportFilename(
      "bib"
    ),

    entries,

    "application/x-bibtex;charset=utf-8"
  );
}


function exportResults(
  format
) {
  if (
    !currentFilteredResults.length
  ) {
    return;
  }


  if (
    format === "json"
  ) {
    exportJson();
  }


  if (
    format === "csv"
  ) {
    exportCsv();
  }


  if (
    format === "bibtex"
  ) {
    exportBibtex();
  }
}

function languageLabel(
  code
) {
  const labels = {
    es: "Español",
    en: "English",
    it: "Italiano",
    nl: "Nederlands",
    fr: "Français",
    de: "Deutsch",
    pt: "Português",
    ca: "Català",
    la: "Latín"
  };

  return labels[code] ||
    String(code).toUpperCase();
}


function setQwen3Controls({
  running = false,
  available = false
} = {}) {
  if (!qwen3OptIn) {
    return;
  }


  qwen3Start.disabled =
    running ||
    !available;

  qwen3Cancel
    .classList
    .toggle(
      "hidden",
      !running
    );
}


function resetQwen3Experiment() {
  qwen3Controller?.abort();
  qwen3Controller = null;
  currentQwen3Order = null;


  if (!qwen3OptIn) {
    return;
  }


  qwen3Progress.textContent =
    navigator.gpu
      ? "Modo opt-in: el orden normal permanece activo."
      : "WebGPU no está disponible; el orden normal permanece activo.";

  setQwen3Controls({
    available:
      Boolean(
        navigator.gpu &&
        currentResponse?.searchMode !==
          "semantic" &&
        currentResults.length
      )
  });
}


async function loadQwen3Scorer() {
  if (!qwen3ScorerPromise) {
    qwen3ScorerPromise =
      import(
        "../vendor/qwen3/qwen3-browser-q8.bundle.mjs"
      )
        .then(
          module =>
            module.createQwen3BrowserQ8Scorer({
              onProgress(event) {
                if (
                  event.phase ===
                  "download"
                ) {
                  qwen3Progress.textContent =
                    `Descargando ${event.file}: ${event.percent.toFixed(1)}%`;
                }
              }
            })
        )
        .catch(
          error => {
            qwen3ScorerPromise =
              null;
            throw error;
          }
        );
  }


  return qwen3ScorerPromise;
}


async function runQwen3Rerank() {
  if (
    !qwen3OptIn ||
    !currentResponse ||
    !currentResults.length ||
    qwen3Controller
  ) {
    return;
  }


  const responseAtStart =
    currentResponse;

  const productionResults =
    [...responseAtStart.results];

  const candidates =
    selectQwen3BrowserQ8Candidates(
      currentSearchQuery,
      productionResults
    );


  qwen3Controller =
    new AbortController();

  const controller =
    qwen3Controller;

  setQwen3Controls({
    running:
      true,
    available:
      true
  });

  qwen3Progress.textContent =
    "Preparando el reordenamiento semántico local…";


  try {
    const scorer =
      await loadQwen3Scorer();


    if (
      controller.signal.aborted
    ) {
      throw new DOMException(
        "Reordenamiento cancelado",
        "AbortError"
      );
    }


    const rawScores = [];


    for (
      let index = 0;
      index < candidates.length;
      index += 1
    ) {
      qwen3Progress.textContent =
        `Evaluando ${index + 1}/${candidates.length} · ` +
        "el orden normal sigue visible";

      rawScores.push(
        await scorer.score(
          candidates[index],
          {
            signal:
              controller.signal
          }
        )
      );
    }


    if (
      currentResponse !==
      responseAtStart
    ) {
      throw new DOMException(
        "La búsqueda cambió",
        "AbortError"
      );
    }


    const reranked =
      rerankTopKByQwen3BrowserQ8(
        productionResults,
        rawScores
      );

    currentResults =
      reranked;

    currentQwen3Order =
      new Map(
        reranked.map(
          (item, index) => [
            item,
            index
          ]
        )
      );

    renderFilters(
      currentResults
    );

    qwen3Progress.textContent =
      "Top 20 reordenado por cercanía semántica. Puedes volver a “Relevancia” para ver el orden normal.";

    status.textContent =
      `${responseAtStart.stats.unique} resultados únicos · orden semántico experimental`;
  } catch (error) {
    if (
      error.name ===
      "AbortError"
    ) {
      qwen3Progress.textContent =
        "Reordenamiento cancelado; se conservó exactamente el orden normal.";
    } else {
      console.error(error);

      qwen3Progress.textContent =
        `El reordenamiento semántico no se aplicó: ${error.message}. Se conservó exactamente el orden normal.`;
    }
  } finally {
    if (
      qwen3Controller ===
      controller
    ) {
      qwen3Controller =
        null;
    }


    setQwen3Controls({
      available:
        Boolean(
          navigator.gpu &&
          currentResponse?.searchMode !==
            "semantic" &&
          currentResults.length &&
          !currentQwen3Order
        )
    });
  }
}


function publicationTypeLabel(
  value
) {
  const labels = {
    article:
      "Artículo",
    "journal-article":
      "Artículo de revista",
    book:
      "Libro",
    "book-chapter":
      "Capítulo de libro",
    dissertation:
      "Tesis",
    "proceedings-article":
      "Ponencia o acta",
    text:
      "Texto de archivo"
  };

  return labels[value] || value;
}


function appendFilterOptions(
  selector,
  values,
  labelForValue
) {
  const select =
    document.querySelector(
      selector
    );

  if (!select) {
    return;
  }

  const existing =
    new Set(
      [...select.options]
        .map(
          option =>
            option.value
        )
    );

  for (
    const value of
    uniqueSorted(values)
  ) {
    if (
      !value ||
      existing.has(value)
    ) {
      continue;
    }

    const option =
      document.createElement(
        "option"
      );

    option.value =
      value;
    option.textContent =
      labelForValue(value);

    select.append(option);
    existing.add(value);
  }
}


function activeSearchFilterCount() {
  return [
    getFilterValue(
      "#filter-year-from"
    ),
    getFilterValue(
      "#filter-year-to"
    ),
    getFilterValue(
      "#filter-language"
    ),
    getFilterValue(
      "#filter-type"
    ),
    (
      getFilterValue(
        "#filter-sort"
      ) || "relevance"
    ) === "relevance"
      ? ""
      : getFilterValue(
          "#filter-sort"
        )
  ].filter(Boolean).length;
}


function updateFilterSummary(
  resultCount = null,
  totalCount = null
) {
  const countEl =
    document.querySelector(
      "#filter-count"
    );

  if (!countEl) {
    return;
  }

  const activeCount =
    activeSearchFilterCount();

  if (
    Number.isFinite(
      resultCount
    ) &&
    Number.isFinite(
      totalCount
    )
  ) {
    countEl.textContent =
      `${resultCount} de ${totalCount} resultados` +
      (
        activeCount
          ? ` · ${activeCount} ${activeCount === 1 ? "ajuste activo" : "ajustes activos"}`
          : ""
      );

    return;
  }

  countEl.textContent =
    activeCount
      ? `${activeCount} ${activeCount === 1 ? "ajuste listo" : "ajustes listos"} para la próxima búsqueda`
      : "Sin restricciones adicionales";
}


function buildSemanticSearchFilters() {
  const filters = {};

  const yearFrom =
    Number(
      getFilterValue(
        "#filter-year-from"
      )
    );

  const yearTo =
    Number(
      getFilterValue(
        "#filter-year-to"
      )
    );

  const language =
    getFilterValue(
      "#filter-language"
    );

  const publicationType =
    getFilterValue(
      "#filter-type"
    );

  if (
    Number.isFinite(yearFrom) &&
    yearFrom > 0
  ) {
    filters.year_from =
      yearFrom;
  }

  if (
    Number.isFinite(yearTo) &&
    yearTo > 0
  ) {
    filters.year_to =
      yearTo;
  }

  if (language) {
    filters.languages = [
      language
    ];
  }

  if (publicationType) {
    filters.publication_type =
      publicationType;
  }

  return filters;
}


function validateSearchFilterRange() {
  const yearFrom =
    Number(
      getFilterValue(
        "#filter-year-from"
      )
    );

  const yearTo =
    Number(
      getFilterValue(
        "#filter-year-to"
      )
    );

  if (
    yearFrom > 0 &&
    yearTo > 0 &&
    yearFrom > yearTo
  ) {
    status.textContent =
      "El año inicial no puede ser posterior al año final.";

    document
      .querySelector(
        "#filter-year-from"
      )
      ?.focus();

    return false;
  }

  return true;
}


function syncFiltersToSearchMode(
  mode
) {
  const semantic =
    mode === "semantic";

  const relevanceOption =
    document.querySelector(
      '#filter-sort option[value="relevance"]'
    );

  const citationsOption =
    document.querySelector(
      '#filter-sort option[value="citations"]'
    );

  const sortSelect =
    document.querySelector(
      "#filter-sort"
    );

  if (relevanceOption) {
    relevanceOption.textContent =
      semantic
        ? "Similitud semántica"
        : "Relevancia";
  }

  if (citationsOption) {
    citationsOption.hidden =
      semantic;
    citationsOption.disabled =
      semantic;
  }

  if (
    semantic &&
    sortSelect?.value ===
      "citations"
  ) {
    sortSelect.value =
      "relevance";
  }

  updateFilterSummary();

  if (currentResults.length) {
    applyFilters();
  }
}


function bindSearchFilters() {
  if (
    !filtersEl ||
    filtersEl.dataset.bound ===
      "true"
  ) {
    return;
  }

  filtersEl.dataset.bound =
    "true";

  filtersEl
    .querySelectorAll(
      "select, input"
    )
    .forEach(element => {
      element.addEventListener(
        "input",
        () => {
          updateFilterSummary();

          if (
            currentResults.length
          ) {
            applyFilters();
          }
        }
      );
    });

  document
    .querySelector(
      "#filter-reset"
    )
    ?.addEventListener(
      "click",
      resetFilters
    );

  filtersEl
    .querySelectorAll(
      "[data-export]"
    )
    .forEach(
      exportButton =>
        exportButton
          .addEventListener(
            "click",
            () =>
              exportResults(
                exportButton.dataset
                  .export
              )
          )
    );

  updateFilterSummary();
}


function renderFilters(
  results
) {
  appendFilterOptions(
    "#filter-language",
    results.map(
      item =>
        effectiveLanguage(
          item
        )
    ),
    languageLabel
  );

  appendFilterOptions(
    "#filter-type",
    results.map(
      item =>
        item.type
    ),
    publicationTypeLabel
  );

  syncFiltersToSearchMode(
    currentResponse?.searchMode
  );

  document
    .querySelector(
      "#filter-exports"
    )
    ?.classList
    .remove("hidden");

  bindSearchFilters();
  applyFilters();
}


function getFilterValue(id) {
  return (
    document
      .querySelector(id)
      ?.value ||
    ""
  );
}


function filterAndSortResults(
  results
) {
  const language =
    getFilterValue(
      "#filter-language"
    );

  const type =
    getFilterValue(
      "#filter-type"
    );

  const sort =
    getFilterValue(
      "#filter-sort"
    ) || "relevance";

  const from =
    Number(
      getFilterValue(
        "#filter-year-from"
      )
    );

  const to =
    Number(
      getFilterValue(
        "#filter-year-to"
      )
    );

  let filtered =
    results.filter(
      item => {

        if (
          language &&
          effectiveLanguage(
            item
          ) !== language
        ) {
          return false;
        }


        if (
          type &&
          item.type !== type
        ) {
          return false;
        }


        if (
          Number.isFinite(from) &&
          from > 0 &&
          (
            !item.year ||
            item.year < from
          )
        ) {
          return false;
        }


        if (
          Number.isFinite(to) &&
          to > 0 &&
          (
            !item.year ||
            item.year > to
          )
        ) {
          return false;
        }


        return true;
      }
    );


  filtered =
    [...filtered];


  if (
    sort === "year-desc"
  ) {
    filtered.sort(
      (a, b) =>
        (b.year || 0) -
        (a.year || 0)
    );
  }


  if (
    sort === "year-asc"
  ) {
    filtered.sort(
      (a, b) =>
        (a.year || 9999) -
        (b.year || 9999)
    );
  }


  if (
    sort === "citations"
  ) {
    filtered.sort(
      (a, b) =>
        (b.citedBy || 0) -
        (a.citedBy || 0)
    );
  }


  if (
    sort === "relevance"
  ) {
    filtered.sort(
      (a, b) =>
        b.relevanceScore -
        a.relevanceScore
    );
  }


  if (
    sort === "qwen3" &&
    currentQwen3Order
  ) {
    filtered.sort(
      (a, b) =>
        currentQwen3Order.get(a) -
        currentQwen3Order.get(b)
    );
  }


  return filtered;
}


function applyFilters() {
  if (!currentResults.length) {
    updateFilterSummary();
    return;
  }

  resetVisibleLimit();

  currentFilteredResults =
    filterAndSortResults(
      currentResults
    );

  publishResearchAtlasFilter();

  renderFilteredResults();

  updateFilterSummary(
    currentFilteredResults.length,
    currentResults.length
  );
}


function fetchMoreButton(
  position
) {
  return `
    <div class="fetch-more-wrap ${position}">
      <button
        type="button"
        class="fetch-more"
      >
        Cargar más resultados
      </button>

      <span>
        Buscar la siguiente página
        en las fuentes académicas activas
      </span>
    </div>
  `;
}

window.addEventListener(
  RESEARCH_ATLAS_OPEN_RECORD_EVENT,
  event => {
    const identity =
      String(
        event.detail?.identity ||
        ""
      );

    if (!identity) {
      return;
    }

    const item =
      (currentResponse?.results || [])
        .find(result =>
          resultIdentityKey(result) ===
          identity
        ) ||
      currentResults
        .find(result =>
          resultIdentityKey(result) ===
          identity
        );

    if (item) {
      openRecord(item);
    }
  }
);


const boundResultActions = new WeakSet();
function bindResultActions() {
  document
    .querySelectorAll(
      ".record-open"
    )
    .forEach(
      button => {
        if (boundResultActions.has(button)) return;
        boundResultActions.add(button);
        button.addEventListener(
          "click",
          () => {
            const id =
              button.dataset.recordId;

            const item =
              currentFilteredResults
                .find(
                  result =>
                    String(
                      recordId(result)
                    ) === id
                );

            if (item) {
              openRecord(item);
            }
          }
        );
      }
    );


  document
    .querySelectorAll(
      ".udeg-open"
    )
    .forEach(
      button => {
        if (boundResultActions.has(button)) return;
        boundResultActions.add(button);
        button.addEventListener(
          "click",
          () => {
            const id =
              button.dataset.recordId;

            const item =
              currentFilteredResults
                .find(
                  result =>
                    String(
                      recordId(result)
                    ) === id
                );

            if (item) {
              openUdegPopup(
                item
              );
            }
          }
        );
      }
    );


}


function showExclusiveAuthorWorks(
  resolution,
  options = {}
) {
  const safeAuthor=localizeClassicalAuthor(sanitizeAuthorOrcid(resolution.author));
  resolution={...resolution,author:safeAuthor,works:(resolution.works||[]).map(work=>removeRejectedWorkOrcid(work,safeAuthor))};
  if (options.resetTimeline) {
    authorArchiveNotice = "";
    authorArchiveSources = [];
    authorArchiveOrcidSummary = null;
    authorArchiveOrcidProfile = null;
    authorTimelineState = {
      unit: "year",
  timelineLimit: 4
    };
    authorWorkBrowserState = {
      query: "",
      letter: "",
      language: ""
    };
  }

  authorArchiveLoading = Boolean(options.loading);
  document.body.classList.add(
    "author-view"
  );
  document.title =
    `${resolution.author.displayName} — Investigación Filosófica`;

  currentParsed = parseQuery(
    resolution.author.displayName,
    philosophyMap
  );

  currentResponse =
    {
      ...buildExclusiveAuthorResponse(
        currentResponse,
        resolution
      ),
      parsed:
        currentParsed
    };
  currentResults =
    currentResponse.results;
  currentFilteredResults =
    currentResponse.results;
  currentSearchQuery =
    resolution.author.displayName;
  input.value =
    resolution.author.displayName;

  if (!options.preserveVisibleLimit) {
    resetVisibleLimit();
  }
  resetQwen3Experiment();
  renderInterpretation(
    currentResponse
  );
  renderStats(
    currentResponse
  );
  renderFilters(
    currentResults
  );

  if (!currentResults.length) {
    renderFilteredResults();
  }

  status.textContent = authorArchiveLoading
    ? `${currentResults.length} obras recuperadas de ${resolution.author.displayName} · búsqueda profunda en curso…`
    : `${currentResults.length} obras recuperadas de ${resolution.author.displayName}${authorArchiveNotice ? " · " + authorArchiveNotice : ""}`;

  researchWorkspace
    ?.classList
    .remove("hidden");
}


function rememberAuthorSourceSearch() {
  if (
    authorSourceSearch ||
    currentResponse?.authorOnly ||
    !currentResponse
  ) {
    return;
  }

  authorSourceSearch = {
    response:
      currentResponse,
    parsed:
      currentParsed,
    results:
      currentResults,
    query:
      currentSearchQuery,
    inputValue:
      input.value,
    activeEngine: {
      ...activeEngine
    }
  };
}


function restoreAuthorSourceSearch() {
  if (!authorSourceSearch) {
    return;
  }

  currentController?.abort();
  authorPortraitSession.close();
  document.body.classList.remove(
    "author-view"
  );
  authorArchiveLoading = false;
  authorArchiveNotice = "";
  authorArchiveSources = [];
  authorArchiveOrcidSummary = null;
  authorArchiveOrcidProfile = null;
  authorTimelineState.timelineLimit = 4;
  document.title =
    "Investigación Filosófica";

  const source =
    authorSourceSearch;
  authorSourceSearch = null;

  currentResponse =
    source.response;
  currentParsed =
    source.parsed;
  currentResults =
    source.results;
  currentSearchQuery =
    source.query;
  input.value =
    source.inputValue;
  activeEngine =
    source.activeEngine;

  publishResearchAtlasResponse(
    currentResponse,
    "complete"
  );

  resetVisibleLimit();
  resetQwen3Experiment();
  renderSearchEngineIndicator();
  renderInterpretation(
    currentResponse
  );
  renderStats(
    currentResponse
  );
  renderFilters(
    currentResults
  );

  status.textContent =
    `${currentResponse.stats.unique} resultados restaurados para ${source.query}`;
}


function openAlexAuthorId(
  value
) {
  return String(value || "")
    .match(
      /(?:openalex\.org\/A|^A?)(\d+)$/i
    )?.[1] || null;
}


function authorWorksUrl(
  authorName,
  identity = {}
) {
  const url = new URL(
    window.location.href
  );
  const exactAuthorId =
    openAlexAuthorId(
      identity.id
    );
  const identityId = String(
    identity.id || ""
  );
  const exactOrcid =
    identity.orcid ||
    (
      /(?:orcid\.org\/)?\d{4}-\d{4}-\d{4}-[\dX]{4}$/i
        .test(identityId)
        ? identityId
        : ""
    );

  url.searchParams.set(
    "view",
    "author"
  );
  url.searchParams.set(
    "author",
    String(authorName || "").trim()
  );

  if (exactAuthorId) {
    url.searchParams.set(
      "authorId",
      exactAuthorId
    );
  } else {
    url.searchParams.delete(
      "authorId"
    );
  }

  if (exactOrcid) {
    url.searchParams.set(
      "authorOrcid",
      exactOrcid
    );
  } else {
    url.searchParams.delete(
      "authorOrcid"
    );
  }

  url.hash = "results";

  return url.toString();
}


function authorWorksRequestFromLocation(
  search
) {
  const params = new URLSearchParams(
    search
  );
  const name = String(
    params.get("author") || ""
  ).trim();

  if (
    params.get("view") !== "author" ||
    !name
  ) {
    return null;
  }

  return {
    name,
    id:
      params.get("authorId") || "",
    orcid:
      params.get("authorOrcid") || ""
  };
}


function currentResolvedAuthor(
  authorId,
  authorName
) {
  const resolution =
    currentResponse
      ?.authorResolution;
  const identities =
    resolution?.status === "multiple"
      ? resolution.identities || []
      : [resolution];
  const normalizedName =
    String(authorName || "")
      .toLocaleLowerCase("und")
      .trim();

  return identities.find(identity =>
    identity?.status === "resolved" &&
    (
      authorId
        ? String(identity.author?.id) ===
          String(authorId)
        : String(
            identity.author?.displayName ||
            ""
          )
            .toLocaleLowerCase("und")
            .trim() === normalizedName
    )
  ) || null;
}


function showAuthorChoice(
  resolution,
  authorName
) {
  currentResponse = {
    ...(currentResponse || {}),
    authorOnlyRequested: true,
    requestedAuthorName:
      authorName,
    authorResolution:
      resolution
  };

  renderFilteredResults();

  status.textContent =
    `Selecciona la identidad correcta para ${authorName}.`;
}


async function openExclusiveAuthorByName(
  authorName,
  trigger = null,
  identity = {}
) {
  const name = String(
    authorName || ""
  ).trim();

  if (!name) {
    return;
  }
  rememberAuthorSourceSearch();

  currentController?.abort();
  const authorController =
    new AbortController();
  currentController =
    authorController;

  button.disabled = true;
  searchModeButtons.forEach(item => {
    item.disabled = true;
  });

  trigger?.setAttribute(
    "aria-busy",
    "true"
  );
  trigger?.setAttribute(
    "disabled",
    ""
  );
  status.textContent =
    `Buscando obras de ${name}…`;

  try {
    const exactId =
      openAlexAuthorId(
        identity.id
      );
    const curatedIdentity = !exactId
      ? findCuratedAuthorIdentity(name)
      : null;
    const canonicalName =
      curatedIdentity?.canonicalName || classicalAuthority(name)?.displayName || name;
    const proposedOrcid = identity.orcid || curatedIdentity?.orcid || null;
    const trustedOrcid = rejectedAuthorOrcid(canonicalName,proposedOrcid) ? null : proposedOrcid;
    const curatedAliases =
      curatedIdentity?.aliases || classicalAuthority(name)?.searchNames || [];
    // Name-only links first resolve against the HF-derived static author index.
    // No OpenAlex API calls or credits are required.
    const foundIdentity = await findSnapshotAuthorIdentity(canonicalName, {
      orcid: trustedOrcid,
      signal: authorController.signal
    });
    // A shared URL with an exact ID keeps that identity authoritative.
    // Enrich it with linked aliases only if the cluster explicitly
    // contains that same ID; never redirect to a mere namesake.
    const liveIdentity = exactId
      ? foundIdentity?.status === "resolved" &&
        foundIdentity.candidate?.linkedAuthorIds?.includes(exactId)
          ? foundIdentity : null
      : foundIdentity;

    if (liveIdentity?.status === "ambiguous") {
      showAuthorChoice({
        status: "ambiguous",
        candidates: liveIdentity.candidates
      }, name);
      return;
    }

    const liveCandidate = liveIdentity?.status === "resolved"
      ? liveIdentity.candidate
      : null;
    const existing =
      currentResolvedAuthor(
        exactId,
        name
      );
    let resolution =
      liveCandidate
        ? await resolveRemoteAuthorCandidate(
            liveCandidate,
            { signal: authorController.signal }
          )
        : existing ||
      (
        exactId
          ? await resolveRemoteAuthorCandidate(
              {
                id: exactId,
                n: name,
                o:
                  trustedOrcid,
                cw: 0
              },
              {
                signal:
                  authorController.signal,
                includeProfile: true
              }
            )
          : await resolveRemoteAuthor(
              name,
              {
                signal:
                  authorController.signal,
                includeProfile: true,
                profileQuery: canonicalName,
                canonicalNames: (curatedIdentity || classicalAuthority(name))
                  ? [canonicalName]
                  : []
              }
            )
      );

    if (
      !exactId &&
      resolution.status !== "resolved" &&
      (
        resolution.status !== "ambiguous" ||
        trustedOrcid
      )
    ) {
      resolution =
        await resolveFederatedAuthor(
          canonicalName,
          {
            orcid: trustedOrcid,
            aliases: [name, ...curatedAliases],
            signal:
              authorController.signal
          }
        );
    }

    if (resolution.status === "resolved" && liveCandidate) {
      resolution = {
        ...resolution,
        author: {
          ...resolution.author,
          displayName: liveCandidate.n || resolution.author.displayName,
          linkedAuthorIds: liveCandidate.linkedAuthorIds || [liveCandidate.id],
          aliases: [...new Set([name,...(liveCandidate.aliases || [])])]
        }
      };
    }

    if (resolution.status === "resolved" && curatedIdentity) {
      resolution = {
        ...resolution,
        author: {
          ...resolution.author,
          displayName: canonicalName,
          sourceDisplayName:
            resolution.author.sourceDisplayName || canonicalName,
          orcid:
            resolution.author.orcid ||
            `https://orcid.org/${curatedIdentity.orcid}`,
          aliases: [...new Set([
            name,
            canonicalName,
            ...curatedAliases,
            ...(resolution.author.aliases || [])
          ])]
        }
      };
    }

    if (resolution.status === "resolved") {
      const safeAuthor=localizeClassicalAuthor(sanitizeAuthorOrcid({
        ...resolution.author,
        orcid:resolution.author.orcid || trustedOrcid || null
      }));
      resolution={...resolution,author:safeAuthor,works:(resolution.works||[]).map(work=>removeRejectedWorkOrcid(work,safeAuthor))};
      // Don't publish an unverified ORCID or use it for portrait lookup while
      // the registry's identity check is pending.
      showExclusiveAuthorWorks(
        {...resolution,author:{...safeAuthor,orcid:null,orcidId:null,orcidProfile:null}},
        { resetTimeline: true, loading: true }
      );

      // The philosophy index is a preview, not a universal bibliography.
      // Read every indexed work for this author and supplement with
      // Crossref / Internet Archive, without using OpenAlex API credits.
      try {
        const deep = await discoverAuthorArchive({
          author: {
            ...resolution.author,
            id: resolution.author.id || exactId,
            orcid: resolution.author.orcid || null
          },
          initialWorks: resolution.works,
          signal: authorController.signal,
          onProgress: ({
            works,source,phase,sources,errors,orcidSummary,orcidProfile,verifiedOrcid,orcidVerification
          }) => {
            if (
              authorController.signal.aborted ||
              currentController !== authorController
            ) return;

            authorArchiveSources = sources;
            authorArchiveOrcidSummary = orcidSummary;
            authorArchiveOrcidProfile =
              orcidProfile || null;
            authorArchiveNotice =
              phase === "started"
                ? (resolution.author?.id
                  ? "Consultando el corpus filosófico y fuentes bibliográficas…"
                  : "Consultando ORCID, Crossref, Internet Archive y catálogos institucionales…")
                : `Consulta de ${source}: ${works.length} obras recuperadas`;

            // Do not discard the initial results or collapse the
            // user's selected year/month after each new page.
            showExclusiveAuthorWorks({
              ...resolution,
              works,
              author: mergeAuthorOrcidProfile({
                ...resolution.author,
                orcid:verifiedOrcid || null,
                orcidId:verifiedOrcid || null,
                orcidVerified:orcidVerification==="verified",
                orcidConflict:resolution.author.orcidConflict || orcidVerification==="conflict",
                corpusWorks: Math.max(
                  Number(resolution.author.corpusWorks || 0),
                  works.length
                )
              }, authorArchiveOrcidProfile)
            }, {loading: true, preserveVisibleLimit: true});
          }
        });

        if (
          authorController.signal.aborted ||
          currentController !== authorController
        ) return;

        authorArchiveSources = deep.sources;
        authorArchiveOrcidSummary = deep.orcidSummary;
        authorArchiveOrcidProfile =
          deep.orcidProfile || null;
        authorArchiveNotice = deep.errors.length
          ? "Ampliación parcial: algunas fuentes no respondieron o su cobertura es limitada"
          : deep.snapshotComplete
            ? "Se consultó el corpus filosófico disponible; pueden faltar obras fuera de la colección"
            : "Bibliografía verificada integrada; los catálogos automáticos pueden seguir siendo parciales";

        showExclusiveAuthorWorks({
          ...resolution,
          works: deep.works,
          author: mergeAuthorOrcidProfile({
            ...resolution.author,
            orcid:deep.verifiedOrcid || null,
            orcidId:deep.verifiedOrcid || null,
            orcidVerified:deep.orcidVerification==="verified",
            orcidConflict:resolution.author.orcidConflict || deep.orcidVerification==="conflict",
            corpusWorks: Math.max(
              Number(resolution.author.corpusWorks || 0),
              deep.works.length
            )
          }, authorArchiveOrcidProfile)
        }, { loading: false, preserveVisibleLimit: true });
      } catch(error) {
        if (authorController.signal.aborted) return;
        console.error("No se pudo completar el catálogo del autor:",error);
        authorArchiveLoading = false;
        authorArchiveNotice = "Búsqueda parcial: no fue posible consultar todas las fuentes";
        showExclusiveAuthorWorks(
          {...resolution,author:{...resolution.author,orcid:null,orcidId:null,orcidProfile:null}},
          { loading: false, preserveVisibleLimit: true }
        );
      }

      return;
    }

    if (
      resolution.status ===
      "ambiguous"
    ) {
      showAuthorChoice(
        resolution,
        name
      );
      return;
    }

    status.textContent =
      `No se pudo identificar con precisión a ${name}.`;
  } catch (error) {
    if (
      error.name !== "AbortError"
    ) {
      status.textContent =
        `No fue posible cargar las obras de ${name}.`;
    }
  } finally {
    if (
      currentController ===
      authorController
    ) {
      button.disabled = false;
      searchModeButtons.forEach(item => {
        item.disabled = false;
      });
    }

    trigger?.removeAttribute(
      "aria-busy"
    );
    trigger?.removeAttribute(
      "disabled"
    );
  }
}


function renderAuthorResolution(
  resolution
) {
  if (
    !resolution ||
    ![
      "resolved",
      "ambiguous",
      "multiple"
    ].includes(resolution.status)
  ) {
    return "";
  }


  if (
    resolution.status ===
    "multiple"
  ) {
    const identities =
      resolution.identities || [];

    return `
      <section
        class="author-resolution is-multiple"
        aria-label="Autores de la consulta"
      >
        <div class="author-resolution-heading">
          <span class="author-resolution-label">
            Relación entre autores
          </span>

          <strong>
            ${identities.length} identidades buscadas
          </strong>

          <p>
            Primero aparecen los artículos que relacionan a más autores de la consulta.
          </p>
        </div>

        <div class="author-profile-grid">
          ${identities.map((identity, index) => {
            if (identity.status === "resolved") {
              const author = identity.author;
              const wikidataUrl =
                author.wikidataId
                  ? `https://www.wikidata.org/wiki/${author.wikidataId}`
                  : null;
              const orcidUrl = author.orcid
                ? (
                    author.orcid.startsWith("http")
                      ? author.orcid
                      : `https://orcid.org/${author.orcid}`
                  )
                : null;

              return `
                <article class="author-profile-card">
                  ${renderAuthorSaveControl(index, author)}
                  <span class="author-profile-query">
                    ${escapeHtml(identity.input)}
                  </span>

                  <strong>
                    <a
                      class="author-work-link author-profile-link"
                      href="${escapeHtml(authorWorksUrl(
                        author.displayName,
                        author
                      ))}"
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Abrir en una pestaña nueva las obras de ${escapeHtml(author.displayName)}"
                    >
                      ${escapeHtml(author.displayName)}
                    </a>
                  </strong>

                  ${
                    author.biography
                      ? `<p>${escapeHtml(author.biography)}</p>`
                      : ""
                  }

                  <div class="author-evidence">
                    ${
                      author.wikipediaUrl
                        ? `
                          <a
                            href="${escapeHtml(author.wikipediaUrl)}"
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Biografía en Wikipedia
                          </a>
                        `
                        : ""
                    }
                    ${
                      wikidataUrl
                        ? `
                          <a
                            href="${escapeHtml(wikidataUrl)}"
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Wikidata
                          </a>
                        `
                        : ""
                    }
                    ${
                      orcidUrl
                        ? `
                          <a
                            href="${escapeHtml(orcidUrl)}"
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            ORCID
                          </a>
                        `
                        : ""
                    }
                  </div>
                </article>
              `;
            }

            if (identity.status === "ambiguous") {
              return `
                <article class="author-profile-card is-ambiguous">
                  <strong>
                    ${escapeHtml(identity.input)}
                  </strong>
                  <p>
                    Selecciona la identidad correcta.
                  </p>
                  <div class="author-candidates">
                    ${(identity.candidates || []).map(candidate => `
                      <button
                        type="button"
                        class="author-candidate"
                        data-author-id="${escapeHtml(candidate.id)}"
                        data-author-index="${index}"
                      >
                        <span>${escapeHtml(candidate.n)}</span>
                        <small>${candidate.cw || 0} obras en el corpus</small>
                      </button>
                    `).join("")}
                  </div>
                </article>
              `;
            }

            return `
              <article class="author-profile-card is-unresolved">
                <strong>${escapeHtml(identity.input)}</strong>
                <p>
                  No se eligió una identidad automáticamente; la búsqueda conserva el nombre escrito.
                </p>
              </article>
            `;
          }).join("")}
        </div>
      </section>
    `;
  }


  if (
    resolution.status ===
    "ambiguous"
  ) {
    const candidates =
      resolution.candidates || [];

    return `
      <section
        class="author-resolution is-ambiguous"
        aria-label="Autores posibles"
      >
        <div>
          <strong>
            Encontré varias personas con ese nombre
          </strong>

          <p>
            No elegí una identidad automáticamente.
            Selecciona el autor correcto para ver sus obras.
          </p>
        </div>

        <div class="author-candidates">
          ${candidates.map(candidate => `
            <button
              type="button"
              class="author-candidate"
              data-author-id="${escapeHtml(candidate.id)}"
            >
              <span>
                ${escapeHtml(candidate.n)}
              </span>

              <small>
                ${candidate.cw || 0} obras registradas en OpenAlex
                ${
                  candidate.affiliation
                    ? ` · ${escapeHtml(candidate.affiliation)}`
                    : ""
                }
                ${
                  candidate.o
                    ? ` · ORCID ${escapeHtml(candidate.o.replace(/^https?:\/\/orcid\.org\//, ""))}`
                    : ""
                }
              </small>
            </button>
          `).join("")}
        </div>
      </section>
    `;
  }


  const author = resolution.author;
  const wikidataUrl =
    author.wikidataId
      ? `https://www.wikidata.org/wiki/${author.wikidataId}`
      : null;
  const orcidUrl = authorOrcidUrl(author.orcid);

  return `
    <section
      class="author-resolution is-resolved"
      aria-label="Identidad del autor"
    >
      ${renderAuthorSaveControl(null, author)}
      <div>
        ${
          currentResponse?.authorOnly &&
          authorSourceSearch
            ? `
              <button
                type="button"
                class="author-back-to-search"
              >
                <span aria-hidden="true">←</span>
                Volver a ${escapeHtml(
                  authorSourceSearch.query ||
                  "la búsqueda anterior"
                )}
              </button>
            `
            : ""
        }

        <span class="author-resolution-label">
          Autor identificado
        </span>

        <strong>
          <a
            class="author-work-link author-profile-link"
            href="${escapeHtml(authorWorksUrl(
              author.displayName,
              author
            ))}"
            target="_blank"
            rel="noopener noreferrer"
            title="Abrir en una pestaña nueva las obras de ${escapeHtml(author.displayName)}"
          >
            ${escapeHtml(author.displayName)}
          </a>
        </strong>

        <small>
          ${
            currentResponse?.authorOnly
              ? "Mostrando únicamente obras de autoría directa"
              : "Obras de autoría directa primero"
          }
        </small>

        ${
          author.biography
            ? `<p>${escapeHtml(author.biography)}</p>`
            : ""
        }
      </div>

      <div class="author-evidence">
        ${
          author.wikipediaUrl
            ? `
              <a
                href="${escapeHtml(author.wikipediaUrl)}"
                target="_blank"
                rel="noopener noreferrer"
              >
                Biografía en Wikipedia
              </a>
            `
            : ""
        }

        ${
          wikidataUrl
            ? `
              <a
                href="${escapeHtml(wikidataUrl)}"
                target="_blank"
                rel="noopener noreferrer"
              >
                Wikidata
              </a>
            `
            : ""
        }

        ${
          orcidUrl
            ? `
              <a
                href="${escapeHtml(orcidUrl)}"
                target="_blank"
                rel="noopener noreferrer"
              >
                ORCID
              </a>
            `
            : ""
        }

        <span>
          Corpus filosófico del proyecto
        </span>
      </div>
    </section>
  `;
}


function bindAuthorResolutionActions() {
  document
    .querySelector(
      ".author-back-to-search"
    )
    ?.addEventListener(
      "click",
      restoreAuthorSourceSearch
    );


  document
    .querySelectorAll(
      ".author-candidate"
    )
    .forEach(button => {
      button.addEventListener(
        "click",
        async () => {
          const multiResolution =
            currentResponse
              ?.authorResolution
              ?.status === "multiple";
          const authorIndex = Number(
            button.dataset.authorIndex
          );
          const candidateSource =
            multiResolution &&
            Number.isInteger(authorIndex)
              ? currentResponse
                  .authorResolution
                  .identities?.[authorIndex]
                  ?.candidates
              : currentResponse
                  ?.authorResolution
                  ?.candidates;
          const candidate =
            candidateSource
              ?.find(item =>
                String(item.id) ===
                button.dataset.authorId
              );

          if (!candidate) {
            return;
          }
          document
            .querySelectorAll(
              ".author-candidate"
            )
            .forEach(item => {
              item.disabled = true;
            });

          status.textContent =
            `Cargando obras de ${candidate.n}…`;

          try {
            // Identity selection is not just an index preview:
            // it must enter the same deep, paginated workflow.
            if (
              !multiResolution &&
              currentResponse?.authorOnlyRequested
            ) {
              await openExclusiveAuthorByName(
                candidate.n,
                null,
                { id: candidate.id, orcid: candidate.o || null }
              );
              return;
            }

            const resolution =
              await resolveRemoteAuthorCandidate(
                candidate,
                {
                  signal:
                    currentController?.signal
                }
              );

            if (multiResolution) {
              const identities = [
                ...currentResponse
                  .authorResolution
                  .identities
              ];

              identities[authorIndex] = {
                input:
                  identities[authorIndex]
                    .input,
                canonicalName:
                  identities[authorIndex]
                    .canonicalName,
                ...resolution
              };

              const groupedResolution = {
                ...currentResponse
                  .authorResolution,
                identities,
                authors: identities
                  .filter(item =>
                    item.status === "resolved"
                  )
                  .map(item => item.author)
              };

              currentResponse =
                augmentWithAuthorResolution(
                  currentResponse,
                  groupedResolution
                );
            } else if (
              currentResponse
                ?.authorOnlyRequested
            ) {
              showExclusiveAuthorWorks(
                resolution
              );

              return;
            } else {
              currentResponse =
                augmentWithAuthorResolution(
                  currentResponse,
                  resolution
                );
            }

            currentResults =
              currentResponse.results;

            resetVisibleLimit();
            renderInterpretation(
              currentResponse
            );
            renderStats(
              currentResponse
            );
            renderFilters(
              currentResults
            );

            status.textContent =
              multiResolution
                ? `Identidad confirmada: ${resolution.author.displayName}`
                : `${resolution.works.length} obras de ${resolution.author.displayName}`;
          } catch (error) {
            if (
              error.name !== "AbortError"
            ) {
              status.textContent =
                "No fue posible cargar ese autor.";
            }
          }
        }
      );
    });
}


function renderAuthorIdentity(
  resolution
) {
  if (!authorIdentityEl) {
    return;
  }

  const markup =
    renderAuthorResolution(
      resolution
    );

  authorIdentityEl.innerHTML =
    markup;
  authorIdentityEl.classList.toggle(
    "hidden",
    !markup
  );

  if (markup) {
    bindAuthorResolutionActions();
  }
}


function clearAuthorIdentity() {
  if (!authorIdentityEl) {
    return;
  }

  authorIdentityEl.innerHTML = "";
  authorIdentityEl.classList.add(
    "hidden"
  );
}


document.addEventListener(
  "click",
  event => {
    const link = event.target
      ?.closest?.(
        "a.author-work-link"
      );

    if (
      !link ||
      !shouldHandleAuthorLinkClick(event)
    ) {
      return;
    }

    event.preventDefault();
    openAuthorDestination(link.href);
  }
);


document.addEventListener(
  "click",
  event => {
    const workButton =
      event.target
        ?.closest?.(
          "[data-save-work-id]"
        );

    if (workButton) {
      const workId =
        workButton.dataset
          .saveWorkId;

      const work =
        [
          ...currentFilteredResults,
          ...currentResults
        ]
          .find(item =>
            recordId(item) ===
            workId
          );

      if (work) {
        window.dispatchEvent(
          new CustomEvent(
            "research-library:save-work",
            {
              detail: {
                work,
                trigger:
                  workButton
              }
            }
          )
        );
      }

      return;
    }


    const authorButton =
      event.target
        ?.closest?.(
          "[data-save-author]"
        );

    if (!authorButton) {
      return;
    }

    const authorIndex =
      authorButton.dataset.saveAuthorIndex;

    const author =
      authorIndex !== undefined
        ? currentResponse
            ?.authorResolution
            ?.identities?.[Number(authorIndex)]
            ?.author
        : currentResponse
            ?.authorResolution
            ?.author;

    if (!author) {
      return;
    }

    window.dispatchEvent(
      new CustomEvent(
        "research-library:save-author",
        {
          detail: {
            author: authorForSave(author),
            trigger:
              authorButton
          }
        }
      )
    );
  }
);


function authorHomeUrl() {
  const url = new URL(
    window.location.href
  );

  for (const parameter of [
    "view",
    "author",
    "authorId",
    "authorOrcid"
  ]) {
    url.searchParams.delete(
      parameter
    );
  }

  url.hash = "";

  return url.toString();
}


function authorMonogram(name) {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (!parts.length) {
    return "Φ";
  }

  return [
    parts[0],
    parts.at(-1)
  ]
    .filter(Boolean)
    .map(part =>
      part.charAt(0).toUpperCase()
    )
    .join("")
    .slice(0, 2);
}


function mergeAuthorOrcidProfile(author, profile) {
  if (!profile) return author;
  return {
    ...author,
    // Keep narrative biography sources separate. ORCID biography is rendered
    // once in the academic-profile section, never copied into the hero.
    aliases: [...new Set([
      ...(author?.aliases || []),
      ...(profile.otherNames || [])
    ].filter(Boolean))],
    orcidProfile: profile
  };
}


function authorCountryLabel(value) {
  const code = String(value || "").trim().toUpperCase();
  if (!code) return "";
  try {
    return new Intl.DisplayNames(["es"], { type: "region" }).of(code) || code;
  } catch {
    return code;
  }
}


function authorProfileDateRange(item = {}) {
  const start = item.startDate?.year || null;
  const end = item.endDate?.year || null;
  if (!start && !end) return "";
  if (start && !end) return start + "–actual";
  if (!start && end) return "hasta " + end;
  return start === end ? String(start) : start + "–" + end;
}


function authorProfileAffiliation(item, label) {
  const location = [
    item.city,
    item.region,
    authorCountryLabel(item.country)
  ].filter(Boolean).join(" · ");
  const date = authorProfileDateRange(item);
  return `
    <li class="author-profile-item">
      <span class="author-profile-item-kind">${escapeHtml(label)}</span>
      <strong>${escapeHtml(item.role || item.organization || "Actividad")}</strong>
      ${item.role && item.organization
        ? `<span>${escapeHtml(item.organization)}</span>` : ""}
      ${item.department
        ? `<small>${escapeHtml(item.department)}</small>` : ""}
      ${location || date
        ? `<small>${escapeHtml([location, date].filter(Boolean).join(" · "))}</small>`
        : ""}
    </li>
  `;
}


function normalizedAuthorNarrative(value) {
  return String(value || "").replace(/\s+/g, " ").trim().toLocaleLowerCase("es");
}


function compactAuthorText(value, maxLength = 430) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text || text.length <= maxLength) return text;

  const slice = text.slice(0, maxLength + 1);
  const sentence = Math.max(
    slice.lastIndexOf(". "),
    slice.lastIndexOf("; "),
    slice.lastIndexOf(": ")
  );
  const word = slice.lastIndexOf(" ");
  const cut = sentence >= Math.round(maxLength * .55)
    ? sentence + 1
    : word >= Math.round(maxLength * .7)
      ? word
      : maxLength;
  return text.slice(0, cut).trim().replace(/[.,;:]+$/, "") + "…";
}


function authorOrcidProfileSummary(profile) {
  if (!profile || profile.error) return "";

  const employment = [...(profile.employments || [])].sort((a, b) =>
    Number(!b.endDate) - Number(!a.endDate) ||
    Number(b.startDate?.year || 0) - Number(a.startDate?.year || 0));
  const education = [...(profile.educations || [])].sort((a, b) =>
    Number(b.endDate?.year || b.startDate?.year || 0) -
    Number(a.endDate?.year || a.startDate?.year || 0));
  const current = employment.find(item => !item.endDate);
  const latestEmployment = current || employment[0] || null;
  const latestEducation = education[0] || null;
  const keywords = [...new Set(profile.keywords || [])].slice(0, 4);
  const parts = [];

  if (latestEmployment?.organization) {
    parts.push(
      (latestEmployment.role || "Actividad académica") +
      " en " + latestEmployment.organization +
      (current ? "." : " (experiencia registrada en ORCID).")
    );
  }

  if (keywords.length) {
    parts.push("Áreas declaradas: " + keywords.join(", ") + ".");
  }

  if (!latestEmployment && latestEducation?.organization) {
    const detail = [
      latestEducation.role,
      latestEducation.department
        ? "Departamento de " + latestEducation.department
        : null
    ].filter(Boolean).join(" · ");
    parts.push(
      "Formación registrada" +
      (detail ? ": " + detail : "") +
      " en " + latestEducation.organization + "."
    );
  }

  if ((profile.distinctions || []).length) {
    const count = profile.distinctions.length;
    parts.push(
      count + (count === 1
        ? " distinción pública registrada en ORCID."
        : " distinciones públicas registradas en ORCID.")
    );
  }

  if (!parts.length && profile.biography) {
    return "Perfil académico y biografía pública disponibles en ORCID.";
  }

  return compactAuthorText(parts.slice(0, 3).join(" "), 430);
}


function renderAuthorProfileBiography(value) {
  const biography = String(value || "").replace(/\s+/g, " ").trim();
  if (!biography) return "";

  if (biography.length <= 620) {
    return `<p class="author-academic-profile-bio">${escapeHtml(biography)}</p>`;
  }

  const preview = compactAuthorText(biography, 420);
  return `
    <details class="author-biography-details">
      <summary>
        <span class="author-biography-preview">${escapeHtml(preview)}</span>
        <span class="author-biography-toggle">
          <span class="author-biography-toggle-closed">Leer biografía completa ↓</span>
          <span class="author-biography-toggle-open">Ocultar biografía ↑</span>
        </span>
      </summary>
      <p class="author-academic-profile-bio author-academic-profile-bio-full">
        ${escapeHtml(biography)}
      </p>
    </details>
  `;
}


function renderAuthorOrcidProfile(profile, orcidUrl) {
  if (!profile || !orcidUrl) return "";

  const employment = [...(profile.employments || [])].sort((a, b) =>
    Number(!b.endDate) - Number(!a.endDate) ||
    Number(b.startDate?.year || 0) - Number(a.startDate?.year || 0));
  const education = [...(profile.educations || [])].sort((a, b) =>
    Number(b.endDate?.year || b.startDate?.year || 0) -
    Number(a.endDate?.year || a.startDate?.year || 0));
  const distinctions = profile.distinctions || [];
  const qualifications = profile.qualifications || [];
  const memberships = profile.memberships || [];
  const services = profile.services || [];
  const invited = profile.invitedPositions || [];
  const funding = profile.fundings || [];
  const keywords = profile.keywords || [];
  const websites = profile.websites || [];
  const countries = profile.countries || [];

  const careerItems = [
    ...employment.slice(0, 6).map(item =>
      authorProfileAffiliation(item,
        item.endDate ? "Experiencia" : "Afiliación actual")),
    ...education.slice(0, 6).map(item =>
      authorProfileAffiliation(item, "Formación"))
  ].join("");

  const milestoneItems = [
    ...distinctions.map(item => [item, "Distinción"]),
    ...qualifications.map(item => [item, "Cualificación"]),
    ...invited.map(item => [item, "Posición invitada"]),
    ...memberships.map(item => [item, "Membresía"]),
    ...services.map(item => [item, "Servicio"])
  ].slice(0, 10).map(([item, label]) =>
    authorProfileAffiliation(item, label)).join("");

  const fundingItems = funding.slice(0, 6).map(item => `
    <li class="author-profile-funding-item">
      <strong>${escapeHtml(item.title || item.organization || "Financiación")}</strong>
      ${item.organization && item.title
        ? `<span>${escapeHtml(item.organization)}</span>` : ""}
      ${item.type ? `<small>${escapeHtml(item.type)}</small>` : ""}
    </li>
  `).join("");

  const hasStructured = Boolean(
    careerItems || milestoneItems || fundingItems ||
    keywords.length || websites.length || countries.length
  );

  return `
    <section class="author-academic-profile ${profile.hasPublicProfileData ? "" : "is-empty"}"
      aria-label="Perfil académico público del autor">
      <div class="author-academic-profile-heading">
        <div>
          <span class="author-section-kicker">Perfil académico · ORCID</span>
          <h2>Biografía y trayectoria</h2>
        </div>
        <a href="${escapeHtml(orcidUrl)}" target="_blank" rel="noopener noreferrer">
          Ver ORCID ↗
        </a>
      </div>

      ${profile.biography
        ? renderAuthorProfileBiography(profile.biography)
        : profile.error
          ? `<p class="author-academic-profile-empty">
              No fue posible consultar el perfil académico de ORCID en esta
              carga. La bibliografía y las demás fuentes permanecen disponibles.
            </p>`
        : !hasStructured
          ? `<p class="author-academic-profile-empty">
              Este registro ORCID no publica biografía, empleo, formación ni
              reconocimientos. La bibliografía pública se integra por separado.
            </p>`
          : `<p class="author-academic-profile-note">
              ORCID no publica una biografía narrativa para este autor; la
              trayectoria visible se construye únicamente con sus campos públicos.
            </p>`}

      ${careerItems ? `
        <div class="author-profile-block">
          <h3>Afiliaciones y formación</h3>
          <ul class="author-profile-list">${careerItems}</ul>
        </div>` : ""}

      ${milestoneItems ? `
        <div class="author-profile-block">
          <h3>Reconocimientos y actividad profesional</h3>
          <ul class="author-profile-list">${milestoneItems}</ul>
        </div>` : ""}

      ${fundingItems ? `
        <div class="author-profile-block">
          <h3>Financiación registrada</h3>
          <ul class="author-profile-funding-list">${fundingItems}</ul>
        </div>` : ""}

      ${keywords.length || countries.length ? `
        <div class="author-profile-facts">
          ${keywords.length ? `
            <div>
              <strong>Áreas / palabras clave</strong>
              <p>${escapeHtml(keywords.join(" · "))}</p>
            </div>` : ""}
          ${countries.length ? `
            <div>
              <strong>Países indicados</strong>
              <p>${escapeHtml(countries.map(authorCountryLabel).join(" · "))}</p>
            </div>` : ""}
        </div>` : ""}

      ${websites.length ? `
        <div class="author-profile-websites">
          ${websites.slice(0, 8).map(site => `
            <a href="${escapeHtml(site.url)}" target="_blank" rel="noopener noreferrer">
              ${escapeHtml(site.name || "Sitio del investigador")} ↗
            </a>`).join("")}
        </div>` : ""}

      <p class="author-profile-source-note">
        Sólo se muestran datos que el titular o una fuente autorizada mantiene
        públicos en ORCID. Ausencia de datos no implica ausencia de trayectoria.
      </p>
    </section>
  `;
}


function normalizeAuthorWorkLookup(
  value
) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es-MX")
    .trim();
}


function authorWorkInitial(
  item
) {
  const normalized =
    normalizeAuthorWorkLookup(
      item?.title
    ).toUpperCase();

  return normalized.match(/[A-Z]/)?.[0] || "";
}


function availableAuthorWorkLetters(
  works
) {
  return [...new Set(
    (works || [])
      .map(authorWorkInitial)
      .filter(Boolean)
  )].sort((a, b) =>
    a.localeCompare(
      b,
      "es-MX"
    )
  );
}


function filterAuthorWorks(
  works
) {
  const query =
    normalizeAuthorWorkLookup(
      authorWorkBrowserState.query
    );
  const letter =
    String(
      authorWorkBrowserState.letter || ""
    ).toUpperCase();

  return (works || []).filter(item => {
    if(authorWorkBrowserState.language && (item?.language || "und") !== authorWorkBrowserState.language)return false;
    if (
      query &&
      !normalizeAuthorWorkLookup(
        item?.title
      ).includes(query)
    ) {
      return false;
    }

    if (
      letter &&
      authorWorkInitial(item) !== letter
    ) {
      return false;
    }

    return true;
  });
}


function renderAuthorWorkBrowser(
  works,
  filteredCount
) {
  const letters =
    availableAuthorWorkLetters(
      works
    );
  const total =
    works.length;
  const activeLetter =
    authorWorkBrowserState.letter;
  const languages=[...new Set(works.map(work=>work.language||"und"))]
    .sort((a,b)=>(a==="es"?-1:b==="es"?1:languageLabel(a).localeCompare(languageLabel(b),"es")));
  const activeLanguage=authorWorkBrowserState.language||"";

  return `
    <div class="author-work-browser" aria-label="Buscar y filtrar obras del autor">
      <div class="author-work-search">
        <label for="author-work-search">
          Buscar en las obras
        </label>

        <div class="author-work-search-field">
          <span aria-hidden="true">⌕</span>
          <input
            id="author-work-search"
            type="search"
            value="${escapeHtml(authorWorkBrowserState.query)}"
            placeholder="Buscar por título…"
            autocomplete="off"
            spellcheck="false"
          >
        </div>

        <small id="author-work-count" aria-live="polite">
          ${filteredCount === total
            ? `${total} ${total === 1 ? "obra" : "obras"}`
            : `${filteredCount} de ${total} obras`}
        </small>
      </div>

      ${languages.length > 1 ? `
        <div class="author-work-alphabet author-work-languages">
          <span>Idioma de la edición</span>
          <div role="group" aria-label="Filtrar obras por idioma">
            ${["",...languages].map(language=>`
              <button type="button" data-author-work-language="${escapeHtml(language)}"
                class="${activeLanguage===language?"is-active":""}"
                aria-pressed="${activeLanguage===language?"true":"false"}">
                ${language?escapeHtml(languageLabel(language))+" ("+works.filter(work=>(work.language||"und")===language).length+")":"Todos"}
              </button>
            `).join("")}
          </div>
        </div>` : ""}
      ${letters.length > 1 ? `
        <div class="author-work-alphabet">
          <span>Índice alfabético</span>
          <div role="group" aria-label="Filtrar obras por inicial">
            <button
              type="button"
              data-author-work-letter=""
              class="${activeLetter ? "" : "is-active"}"
              aria-pressed="${activeLetter ? "false" : "true"}"
            >
              Todas
            </button>

            ${letters.map(letter => `
              <button
                type="button"
                data-author-work-letter="${letter}"
                class="${activeLetter === letter ? "is-active" : ""}"
                aria-pressed="${activeLetter === letter ? "true" : "false"}"
              >
                ${letter}
              </button>
            `).join("")}
          </div>
        </div>
      ` : ""}
    </div>
  `;
}


function renderAuthorWorkCollection(
  author,
  works
) {
  const filteredWorks =
    filterAuthorWorks(
      works
    );
  const visibleWorks =
    filteredWorks.slice(
      0,
      visibleLimit
    );
  const archiveReview=createHistoricalArchiveReview(author,currentResponse?.results||works);

  if (!filteredWorks.length) {
    return `
      <div class="author-work-empty">
        <strong>No hay obras que coincidan con este filtro.</strong>
        <span>Pruebe con otro término o vuelva a mostrar todas las iniciales disponibles.</span>
        <button id="author-work-reset" type="button">
          Limpiar búsqueda
        </button>
      </div>
    `;
  }

  return `
    <div class="author-work-grid">
      ${visibleWorks.map((item, index) => {
        const attribution=archiveReview.decisions.get(item);
        const collab=historicalWorkCollaboration(item,author,attribution);

        return renderResult({
          ...item,
          historicalAttribution:attribution,
          collaborationKind:
            collab.kind,
          collaborationCount:
            collab.count
        }, index);
      }).join("")}
    </div>

    ${filteredWorks.length > visibleLimit
      ? `
        <div class="load-more-wrap">
          <button id="load-more" type="button" class="load-more">
            Mostrar más obras
          </button>
          <span>
            Mostrando ${visibleWorks.length} de ${filteredWorks.length}
          </span>
        </div>
      `
      : `
        <div class="load-more-wrap">
          <span>
            Mostrando
            ${filteredWorks.length === works.length ? " todas las" : ""}
            ${filteredWorks.length}
            ${filteredWorks.length === 1 ? "obra" : "obras"}
            ${filteredWorks.length === works.length ? "cargadas" : "filtradas"}
          </span>
        </div>
      `
    }
  `;
}


function bindAuthorWorkCollectionActions() {
  document
    .querySelector(
      "#load-more"
    )
    ?.addEventListener(
      "click",
      () => {
        visibleLimit += 20;
        updateAuthorWorkCollection();
      }
    );

  document
    .querySelector(
      "#author-work-reset"
    )
    ?.addEventListener(
      "click",
      () => {
        authorWorkBrowserState = {
          query: "",
          letter: "",
          language: ""
        };
        resetVisibleLimit();

        const search =
          document.querySelector(
            "#author-work-search"
          );

        if (search) {
          search.value = "";
          search.focus();
        }

        updateAuthorWorkCollection();
      }
    );
}


function updateAuthorWorkCollection() {
  const root =
    document.querySelector(
      "#author-work-collection"
    );

  if (
    !root ||
    currentResponse?.authorOnly !== true
  ) {
    return;
  }

  const works =
    currentFilteredResults || [];
  const author =
    currentResponse.authorResolution
      ?.author;

  if (!author) {
    return;
  }

  root.innerHTML =
    renderAuthorWorkCollection(
      author,
      works
    );

  const filteredCount =
    filterAuthorWorks(
      works
    ).length;

  const count =
    document.querySelector(
      "#author-work-count"
    );

  if (count) {
    count.textContent =
      filteredCount === works.length
        ? `${works.length} ${works.length === 1 ? "obra" : "obras"}`
        : `${filteredCount} de ${works.length} obras`;
  }

  document
    .querySelectorAll(
      "[data-author-work-letter]"
    )
    .forEach(button => {
      const active =
        button.dataset
          .authorWorkLetter ===
        authorWorkBrowserState.letter;

      button.classList.toggle(
        "is-active",
        active
      );
      button.setAttribute(
        "aria-pressed",
        active ? "true" : "false"
      );
    });

  document.querySelectorAll("[data-author-work-language]").forEach(button=>{
    const active=button.dataset.authorWorkLanguage===(authorWorkBrowserState.language||"");
    button.classList.toggle("is-active",active);
    button.setAttribute("aria-pressed",String(active));
  });
  bindResultActions();
  bindAuthorWorkCollectionActions();
}


function bindAuthorWorkBrowser() {
  document.querySelectorAll("[data-author-work-language]").forEach(button=>{
    button.addEventListener("click",()=>{
      authorWorkBrowserState.language=button.dataset.authorWorkLanguage||"";
      resetVisibleLimit();
      updateAuthorWorkCollection();
    });
  });
  document
    .querySelector(
      "#author-work-search"
    )
    ?.addEventListener(
      "input",
      event => {
        authorWorkBrowserState.query =
          event.currentTarget.value;
        resetVisibleLimit();
        updateAuthorWorkCollection();
      }
    );

  document
    .querySelectorAll(
      "[data-author-work-letter]"
    )
    .forEach(button => {
      button.addEventListener(
        "click",
        () => {
          authorWorkBrowserState.letter =
            button.dataset
              .authorWorkLetter || "";
          resetVisibleLimit();
          updateAuthorWorkCollection();
        }
      );
    });

  bindAuthorWorkCollectionActions();
}


function renderAuthorPage(
  response
) {
  const resolution =
    response.authorResolution;
  const author =
    resolution.author;
  const works =
    response.results || [];
  const summary =
    summarizeAuthorCorpus(
      author,
      works
    );
  const archiveReview=createHistoricalArchiveReview(author,works);
  const analyticalSummary=summarizeAuthorCorpus(author,archiveReview.analysisWorks);
  const collaborationSummary=summarizeHistoricalCollaborations(author,works,archiveReview);
  const aliasNames = [...new Set((author.aliases || [])
    .filter(alias => alias && alias !== author.displayName))];
  const identifiedOrcid = normalizedAuthorOrcid(author.orcid);
  const orcidProfile =
    author.orcidProfile || authorArchiveOrcidProfile || null;
  const orcidProfileSummary = authorOrcidProfileSummary(orcidProfile);
  const sourceBiography = String(author.biography || "").trim();
  const orcidBiography = String(orcidProfile?.biography || "").trim();
  const distinctSourceBiography =
    sourceBiography &&
    normalizedAuthorNarrative(sourceBiography) !==
      normalizedAuthorNarrative(orcidBiography)
      ? sourceBiography
      : "";
  const heroBiography = compactAuthorText(
    orcidProfile
      ? (
          orcidProfileSummary ||
          distinctSourceBiography ||
          (orcidBiography
            ? "Perfil académico y biografía pública disponibles en ORCID."
            : "")
        )
      : sourceBiography,
    430
  );
  const bibliographicSources = [...new Set(works.flatMap(authorWorkSources))];
  const multiSourceWorks = works.filter(work =>
    authorWorkSources(work).length > 1).length;
  const orcidListedWorks = works.filter(work =>
    work.orcidRecord === true || authorWorkSources(work).includes("ORCID")).length;
  const collaboratorCards = collaborationSummary.collaborators.slice(0, 12)
    .map(person => `
      <a class="author-coauthor-link"
        href="${escapeHtml(authorWorksUrl(person.name, {
          id: person.id, orcid: person.orcid
        }))}"
        target="_blank" rel="noopener noreferrer">
        <span>${escapeHtml(person.name)}</span>
        <strong>${person.count} ${person.count === 1 ? "obra" : "obras"}</strong>
      </a>`)
    .join("");
  const federatedCatalog =
    author.catalog === "federated";
  const catalogSources =
    author.catalogSources || [];
  const catalogNoticeSubject =
    catalogSources.length === 1
      ? `${catalogSources[0]} devolvió`
      : catalogSources.length > 1
        ? `${catalogSources.join(" e ")} devolvieron`
        : "Los catálogos federados devolvieron";
  const yearSpan =
    summary.yearFrom && summary.yearTo
      ? (
          summary.yearFrom === summary.yearTo
            ? String(summary.yearFrom)
            : `${summary.yearFrom}–${summary.yearTo}`
        )
      : "Sin fecha suficiente";
  const languages =
    summary.languages
      .map(item => `
        <span>
          ${escapeHtml(
            languageLabel(item.value)
          )}
          <strong>${item.count}</strong>
        </span>
      `)
      .join("");
  const types =
    summary.types
      .map(item => `
        <span>
          ${escapeHtml(
            recordTypeLabel({
              type: item.value
            })
          )}
          <strong>${item.count}</strong>
        </span>
      `)
      .join("");
  const focuses =
    analyticalSummary.focuses
      .map(item => `
        <span class="author-focus-term">
          ${escapeHtml(item.term)}
          <small>${item.count}</small>
        </span>
      `)
      .join("");
  const maxDecade = Math.max(
    1,
    ...analyticalSummary.decades.map(item =>
      item.count
    )
  );
  const decades =
    analyticalSummary.decades
      .map(item => `
        <div class="author-decade-row">
          <span>${escapeHtml(item.label)}</span>
          <div aria-hidden="true">
            <i style="width: ${Math.max(
              8,
              Math.round(
                item.count /
                maxDecade *
                100
              )
            )}%"></i>
          </div>
          <strong>${item.count}</strong>
        </div>
      `)
      .join("");
  const wikidataUrl =
    author.wikidataId
      ? `https://www.wikidata.org/wiki/${author.wikidataId}`
      : null;
  const orcidUrl = authorOrcidUrl(author.orcid);
  const corpusNotice =
    federatedCatalog
      ? `${summary.loadedWorks} registros con autoría documentada en los catálogos consultados, incluidas variantes de nombre y obras colectivas; no afirma exhaustividad.`
      : summary.corpusWorks > summary.loadedWorks
        ? `El índice registra ${summary.corpusWorks.toLocaleString("es-MX")} obras; esta vista presenta hasta ${summary.loadedWorks}.`
        : `La vista contiene las ${summary.loadedWorks} obras publicables disponibles en el índice.`;

  return `
    <article class="author-page">
      <header class="author-page-hero">
        <div class="author-page-identity">
          <a
            class="author-page-back"
            href="${escapeHtml(authorHomeUrl())}"
          >
            <span aria-hidden="true">←</span>
            Nueva búsqueda
          </a>

          <span class="author-page-eyebrow">
            ${
              federatedCatalog
                ? "Archivo de autor · catálogo federado"
                : "Archivo de autor · corpus propio"
            }
          </span>

          <h1>${escapeHtml(author.displayName)}</h1>

          ${hasVerifiedAuthHint() ? `<div class="detail-save-actions author-page-save-actions" aria-label="Guardar este autor">${renderAuthorSaveControl(null, authorForSave(author), true)}</div>` : ""}

          <p class="author-page-biography">
            ${escapeHtml(
              heroBiography ||
              (
                orcidProfile && !orcidProfile.hasPublicProfileData
                  ? "El registro ORCID público de este autor no incluye una biografía o afiliaciones. Esta ficha reúne su bibliografía y las fuentes académicas disponibles."
                  : federatedCatalog
                    ? "Publicaciones atribuidas por campos de creador, variantes del nombre y ORCID cuando está disponible. Las autorías colectivas pueden requerir verificación adicional."
                    : "Identidad bibliográfica confirmada en el corpus OpenAlex Philosophy."
              )
            )}
          </p>

          ${aliasNames.length ? `
            <p class="author-page-aliases">
              <strong>También figura como:</strong>
              ${escapeHtml(aliasNames.join(" · "))}
            </p>` : ""}

          <div class="author-page-evidence">
            ${
              author.wikipediaUrl
                ? `<a href="${escapeHtml(author.wikipediaUrl)}" target="_blank" rel="noopener noreferrer">Wikipedia</a>`
                : ""
            }
            ${
              wikidataUrl
                ? `<a href="${escapeHtml(wikidataUrl)}" target="_blank" rel="noopener noreferrer">Wikidata</a>`
                : ""
            }
            ${
              orcidUrl
                ? `<a href="${escapeHtml(orcidUrl)}" target="_blank" rel="noopener noreferrer">ORCID · ${escapeHtml(identifiedOrcid)}</a>`
                : ""
            }
          </div>
          ${orcidUrl ? `
            <p class="author-orcid-explainer">
              ORCID identifica este perfil. «Registrada en ORCID» significa que
              la publicación aparece en el registro público del investigador;
              no constituye verificación editorial independiente.
            </p>` : ""}
        </div>

        <div class="siva-author-portrait-slot">
        <div class="author-page-seal" aria-hidden="true">
          <span>${escapeHtml(authorMonogram(author.displayName))}</span>
          <small>${federatedCatalog ? "Autor en catálogos" : "Autor identificado"}</small>
        </div>
          <figure class="siva-portrait" hidden></figure>
        </div>
      </header>

      ${renderAuthorOrcidProfile(orcidProfile, orcidUrl)}

      <section class="author-page-metrics" aria-label="Resumen del corpus del autor">
        <div>
          <span>${
            federatedCatalog
              ? "Obras recuperadas"
              : "Obras en el corpus"
          }</span>
          <strong>${summary.corpusWorks.toLocaleString("es-MX")}</strong>
          <small>${summary.loadedWorks} disponibles en esta vista</small>
        </div>
        <div>
          <span>Periodo visible</span>
          <strong>${escapeHtml(yearSpan)}</strong>
          <small>Según años bibliográficos disponibles</small>
        </div>
        <div>
          <span>Idiomas</span>
          <strong>${summary.languages.length}</strong>
          <small>En las obras mostradas</small>
        </div>
        <div>
          <span>Tipos documentales</span>
          <strong>${summary.types.length}</strong>
          <small>Clasificación de la fuente</small>
        </div>
      </section>

      <section class="author-page-source-summary" aria-label="Procedencia de publicaciones">
        <div><strong>${bibliographicSources.length}</strong><span>fuentes bibliográficas identificadas</span></div>
        <div><strong>${multiSourceWorks}</strong><span>obras presentes en varias fuentes</span></div>
        <div><strong>${orcidListedWorks}</strong><span>obras registradas en ORCID</span></div>
        ${identifiedOrcid ? `<p class="author-orcid-coverage">
          ${authorArchiveOrcidSummary?.totalGroups != null
            ? `ORCID devuelve ${authorArchiveOrcidSummary.totalGroups} grupos de obras públicas; ${authorArchiveOrcidSummary.returnedWorks} contienen títulos utilizables. Tras unificar fuentes, ${orcidListedWorks} permanecen en el archivo.`
            : authorArchiveOrcidSummary?.error
              ? "No se pudo consultar directamente ORCID. El catálogo está parcial."
              : authorArchiveLoading
                ? "Recuperando las obras públicas del registro ORCID…"
                : "Cobertura ORCID no verificada; consulte su registro público."}
          ${orcidUrl ? `<a href="${escapeHtml(orcidUrl)}" target="_blank" rel="noopener noreferrer">Ver registro ORCID</a>` : ""}
        </p>` : ""}
        <p>Fuentes: ${bibliographicSources.length
          ? escapeHtml(bibliographicSources.join(" · "))
          : "Pendiente de identificar"}. ORCID cuenta como registro bibliográfico público cuando una obra está declarada allí; el identificador personal ORCID no se cuenta como fuente adicional.</p>
      </section>

      <section class="author-timeline-placeholder" id="author-timeline-root"></section>

      ${archiveReview.reviewCount||archiveReview.editorialCount?`<p class="author-method-note author-attribution-review-notice">${archiveReview.reviewCount} registros con atribución por revisar y ${archiveReview.editorialCount} con participación editorial. Se conservan en la bibliografía; no se incluyen en el mapa léxico ni en la distribución por décadas. Sus colaboraciones se cuentan como no concluyentes.</p>`:""}
      <section class="author-page-analysis">
        <div class="author-analysis-card author-focus-card">
          <span class="author-section-kicker">Mapa léxico</span>
          <h2>Enfoques visibles en los títulos</h2>
          <div class="author-focus-cloud">
            ${
              focuses ||
              "<p>No hay títulos suficientes para extraer recurrencias.</p>"
            }
          </div>
          <p class="author-method-note">
            Indicadores automáticos por frecuencia de palabras en títulos; no son etiquetas humanas ni una interpretación exhaustiva de la obra.
          </p>
        </div>

        <div class="author-analysis-card">
          <span class="author-section-kicker">Cronología</span>
          <h2>Distribución por década</h2>
          <div class="author-decade-chart">
            ${
              decades ||
              "<p>No hay años suficientes para construir la cronología.</p>"
            }
          </div>
        </div>
      </section>

      <section class="author-collaboration-summary" aria-label="Autorías y colaboraciones">
        <span class="author-section-kicker">Red de autoría</span>
        <h2>Obras individuales y colaboraciones</h2>
        <div class="author-collaboration-counts">
          <div><strong>${collaborationSummary.individual}</strong><span>Individuales confirmadas</span></div>
          <div><strong>${collaborationSummary.collaboration}</strong><span>Colaboraciones y coordinación</span></div>
          <div><strong>${collaborationSummary.unknown}</strong><span>Autoría no concluyente</span></div>
        </div>
        ${collaboratorCards ? `
          <h3>Colaboradores identificados</h3>
          <div class="author-coauthor-list">${collaboratorCards}</div>
        ` : ""}
        <p>Se cuentan únicamente las publicaciones recuperadas. Los coautores proceden del índice de autorías del corpus filosófico o de metadatos bibliográficos verificados.</p>
      </section>

      <section class="author-page-taxonomy" aria-label="Idiomas y tipos documentales">
        <div>
          <span class="author-section-kicker">Idiomas</span>
          <div>${languages || "<span>Sin datos</span>"}</div>
        </div>
        <div>
          <span class="author-section-kicker">Tipos de obra</span>
          <div>${types || "<span>Sin datos</span>"}</div>
        </div>
      </section>

      <section class="author-page-works">
        <div class="author-archive-discovery" role="status" aria-live="polite">
          <strong>${authorArchiveLoading ? "Buscando publicaciones del autor…" : "Archivo de publicaciones recuperadas"}</strong>
          <span>${escapeHtml(authorArchiveNotice ||
            (authorArchiveLoading ? "Consultando fuentes académicas…" :
              "Resultados disponibles en los catálogos consultados."))}</span>
          ${authorArchiveSources.length
            ? `<small>Fuentes consultadas: ${escapeHtml(authorArchiveSources.join(" · "))}</small>`
            : ""}
          <small>El total recuperado no equivale necesariamente a la obra completa del autor.</small>
        </div>
        <div class="author-page-works-heading">
          <div>
            <span class="author-section-kicker">Bibliografía</span>
            <h2>${
              federatedCatalog
                ? "Obras recuperadas"
                : "Obras en el corpus"
            }</h2>
          </div>
          <p>${escapeHtml(corpusNotice)}</p>
        </div>

        ${renderAuthorWorkBrowser(
          currentFilteredResults,
          filterAuthorWorks(
            currentFilteredResults
          ).length
        )}

        <div id="author-work-collection">
          ${renderAuthorWorkCollection(
            author,
            currentFilteredResults
          )}
        </div>
      </section>
    </article>
  `;
}

function renderFilteredResults() {
  const semanticResults =
    currentResponse?.searchMode ===
    "semantic";
  const authorOnlyResults =
    currentResponse?.authorOnly ===
    true;

  const visible =
    currentFilteredResults
      .slice(
        0,
        visibleLimit
      );


  const errorHtml =
    currentResponse?.errors?.length
      ? renderErrors(
          currentResponse.errors
        )
      : "";


  if (authorOnlyResults) {
    clearAuthorIdentity();

    resultsEl.innerHTML =
      errorHtml +
      renderAuthorPage(
        currentResponse
      );

    void authorPortraitSession.open(currentResponse.authorResolution?.author,
      resultsEl.querySelector(".siva-author-portrait-slot"), currentResponse.results || []);

    mountAuthorTimeline(
      resultsEl.querySelector("#author-timeline-root"),
      currentResponse.results || [],
      authorTimelineState,
      {
        loading: authorArchiveLoading,
        authorOrcid: currentResponse.authorResolution?.author?.orcid,
        author: currentResponse.authorResolution?.author,
        onOpenWork: index => {
          const work = currentResponse.results?.[index];
          if (work) openRecord(work);
        }
      }
    );

    bindAuthorWorkBrowser();
    bindAuthorResolutionActions();
    bindResultActions();
    searchResultAutoScroll.reveal();
    return;
  }


  authorPortraitSession.close();
  renderAuthorIdentity(
    currentResponse?.authorResolution
  );


  let nextResultMarkup =
    errorHtml +
    (
      semanticResults ||
      authorOnlyResults
        ? ""
        : fetchMoreButton("top")
    ) +
    visible
      .map(
        renderResult
      )
      .join("");


  if (
    currentFilteredResults.length >
    visibleLimit
  ) {
    nextResultMarkup += `
        <div class="load-more-wrap">

          <button
            id="load-more"
            type="button"
            class="load-more"
          >
            Mostrar más
          </button>

          <span>
            Mostrando ${visible.length}
            de ${currentFilteredResults.length}
          </span>

        </div>
      `;


  } else if (
    currentFilteredResults.length
  ) {
    nextResultMarkup += `
        <div class="load-more-wrap">
          <span>
            Mostrando todos los
            ${currentFilteredResults.length}
            resultados cargados
          </span>
        </div>
      `;
  }


  if (
    !semanticResults &&
    !authorOnlyResults
  ) {
    nextResultMarkup += fetchMoreButton("bottom");
  }


  reconcileResultMarkup(resultsEl, nextResultMarkup);
  // Pager nodes are refreshed on every update; result cards are not.
    document
      .querySelector(
        "#load-more"
      )
      ?.addEventListener(
        "click",
        () => {
          visibleLimit += 20;
          renderFilteredResults();
        }
      );

  document
    .querySelectorAll(
      ".fetch-more"
    )
    .forEach(
      button =>
        button.addEventListener(
          "click",
          loadMoreResults
        )
    );


  bindResultActions();
  bindAuthorResolutionActions();
  searchResultAutoScroll.reveal();
}


function resetVisibleLimit() {
  visibleLimit = 20;
}

function resetFilters() {
  const ids = [
    "#filter-year-from",
    "#filter-year-to",
    "#filter-language",
    "#filter-type"
  ];


  for (const id of ids) {
    const element =
      document.querySelector(id);

    if (element) {
      element.value = "";
    }
  }


  const sort =
    document.querySelector(
      "#filter-sort"
    );

  if (sort) {
    sort.value =
      "relevance";
  }


  updateFilterSummary();

  if (currentResults.length) {
    applyFilters();
  }
}

function renderResults(
  response
) {
  if (
    !response.results.length
  ) {
    resultsEl.innerHTML = `
      <div class="result-card">
        No se encontraron resultados.
      </div>
    `;

    return;
  }


  resultsEl.innerHTML =
    response.results
      .slice(0, 30)
      .map(
        renderResult
      )
      .join("");
}


function renderErrors(
  errors
) {
  if (!errors.length) {
    return "";
  }


  const openAlexLimited =
    errors.filter(
      error =>
        error.provider ===
          "OpenAlex" &&
        /429|temporalmente limitado/i
          .test(
            error.message ||
            ""
          )
    );


  const otherErrors =
    errors.filter(
      error =>
        !openAlexLimited.includes(
          error
        )
    );


  const notices = [];


  if (
    openAlexLimited.length
  ) {
    notices.push(`
      <div
        class="source-notice source-notice-openalex"
        role="status"
      >

        <div class="source-notice-icon">
          OA
        </div>


        <div class="source-notice-copy">

          <div class="source-notice-heading">

            <strong>
              OpenAlex está temporalmente en pausa
            </strong>

            <span class="source-status-pill">
              Límite gratuito temporal
            </span>

          </div>


          <p>
            La búsqueda continúa con Crossref.
            Los accesos institucionales siguen
            disponibles en las fichas.
          </p>

        </div>

      </div>
    `);
  }


  if (
    otherErrors.length
  ) {
    const items =
      otherErrors
        .map(
          error => `
            <li>
              <strong>
                ${escapeHtml(
                  error.provider
                )}
              </strong>

              ${
                error.query
                  ? `
                    <span>
                      · ${escapeHtml(
                        error.query
                      )}
                    </span>
                  `
                  : ""
              }

              <code>
                ${escapeHtml(
                  error.message
                )}
              </code>
            </li>
          `
        )
        .join("");


    notices.push(`
      <details class="source-error-details">

        <summary>
          ${
            otherErrors.length === 1
              ? "Una fuente no respondió"
              : `${otherErrors.length} fuentes no respondieron`
          }
        </summary>

        <p>
          Los resultados disponibles se
          muestran normalmente.
        </p>

        <ul>
          ${items}
        </ul>

      </details>
    `);
  }


  return `
    <div class="source-notices">
      ${notices.join("")}
    </div>
  `;
}


async function loadMoreResults() {
  if (
    !currentResponse ||
    !philosophyMap
  ) {
    return;
  }

  qwen3Controller?.abort();

  setFetchMoreButtonsState(
    "Buscando más…"
  );

  status.textContent =
    "Buscando más literatura…";

  try {
    const depth =
      Number(
        document.querySelector(
          "#search-depth"
        )?.value || 12
      );

    let response =
      await searchMorePhilosophy(
        currentResponse,
        philosophyMap,
        {
          signal:
            currentController?.signal,

          openAlex: {
            perPage:
              depth
          },

          crossref: {
            rows:
              depth
          },

          orcid: {
            enabled: true,
            rows: Math.min(depth, 8),
            profilesPerPage: 2,
            preferredAuthorResolution:
              currentResponse?.authorResolution || null
          },

          onProgress(progress) {
            status.textContent =
              `Ampliando ${progress.completed}/${progress.total}: ` +
              `${progress.expansion.query}`;
          }
        }
      );

    response =
      augmentWithAuthorResolution(
        response,
        currentResponse.authorResolution
      );

    currentResponse =
      response;

    currentResults =
      response.results;

    const topologyRequestId =
      nextResearchAtlasRequestId(
        "load-more"
      );

    const topologyReady =
      waitForResearchAtlasTopology(
        topologyRequestId
      );

    publishResearchAtlasResponse(
      response,
      "complete",
      {
        requestId:
          topologyRequestId,
        reason:
          "load-more"
      }
    );

    resetQwen3Experiment();

    /*
     * Renderizamos de inmediato el lote nuevo,
     * pero mantenemos "Cargar más" bloqueado
     * hasta que D3 termine la topología.
     */
    renderStats(
      response
    );

    applyFilters();

    visibleLimit =
      Math.min(
        currentFilteredResults.length,
        Math.max(
          visibleLimit,
          40
        )
      );

    renderFilteredResults();

    setFetchMoreButtonsState(
      "Conectando semánticamente…"
    );

    status.textContent =
      `${response.stats.unique} resultados únicos · lote ${response.pagination.batch} · conectando el Atlas semántico…`;

    const topology =
      await topologyReady;

    if (
      topology.status ===
        "ready"
    ) {
      const qwen =
        topology.qwen;

      status.textContent =
        qwen
          ? (
              `${response.stats.unique} resultados únicos · lote ${response.pagination.batch} · ` +
              `${qwen.semanticEdgesAdded} conexiones semánticas · ` +
              `${qwen.vectorsVerified} obras con vector`
            )
          : (
              `${response.stats.unique} resultados únicos · lote ${response.pagination.batch} · ` +
              "Atlas actualizado con respaldo textual"
            );
    } else {
      status.textContent =
        `${response.stats.unique} resultados únicos · lote ${response.pagination.batch} · ` +
        "el Atlas semántico continúa actualizándose";
    }

  } catch (error) {
    if (
      error.name ===
      "AbortError"
    ) {
      return;
    }

    console.error(error);

    status.textContent =
      `No se pudieron cargar más resultados: ${error.message}`;

  } finally {
    setFetchMoreButtonsState(
      "Cargar más resultados",
      false
    );
  }
}


function renderSearchLoadingCards() {
  return `
    <div class="search-loading-grid" aria-hidden="true">
      ${Array.from(
        {
          length: 3
        },
        () => `
          <div class="search-loading-card">
            <div class="loading-folio-mark"></div>
            <div class="loading-folio-body">
              <span></span><span></span><span></span><span></span>
              <div class="loading-folio-actions"><i></i><i></i><i></i></div>
            </div>
          </div>
        `
      ).join("")}
    </div>
  `;
}


function renderSearchLoading() {
  return `
    <div class="search-live-progress">
      <span class="search-live-spinner" aria-hidden="true"></span>

      <div>
        <strong>
          Buscando literatura filosófica…
        </strong>

        <span>
          Los primeros resultados aparecerán conforme respondan las fuentes.
        </span>
      </div>
    </div>

    ${renderSearchLoadingCards()}
  `;
}


function renderSemanticSearchLoading(
  elapsedSeconds = 0
) {
  const message =
    elapsedSeconds < 4
      ? "Preparando la consulta y conectando con el corpus propio."
      : (
          elapsedSeconds < 10
            ? "Comparando el significado y consultando fuentes académicas complementarias."
            : "La búsqueda continúa activa; el corpus, Crossref, ORCID, Internet Archive y UdeG responden a ritmos distintos."
        );

  return `
    <div class="search-live-progress semantic-progress">
      <span class="search-live-spinner" aria-hidden="true"></span>

      <div>
        <strong>
          Buscando por significado · ${elapsedSeconds} s
        </strong>

        <span>
          ${message}
        </span>
      </div>
    </div>

    ${renderSearchLoadingCards()}
  `;
}


function renderProgressiveSearch(
  response,
  progress
) {
  currentResponse =
    response;

  currentParsed =
    response.parsed;

  currentResults =
    response.results;

  currentFilteredResults =
    filterAndSortResults(
      response.results
    );

  publishResearchAtlasResponse(
    response,
    "partial"
  );

  publishResearchAtlasFilter();


  renderInterpretation(
    response
  );

  renderStats(
    response
  );

  renderAuthorIdentity(
    response.authorResolution
  );


  const currentExpansion =
    Math.min(
      progress.completedExpansions +
        1,
      progress.totalExpansions
    );

  const visible =
    currentFilteredResults.slice(
      0,
      20
    );

  const resultMarkup =
    visible.length
      ? visible
          .map(
            renderResult
          )
          .join("")
      : (
          response.results.length
            ? `
                <div class="search-filter-empty">
                  Los resultados recibidos todavía no coinciden con los parámetros seleccionados.
                </div>
              `
            : renderSearchLoadingCards()
        );


  reconcileResultMarkup(resultsEl, `
    <div class="search-live-progress has-results">
      <span class="search-live-spinner" aria-hidden="true"></span>

      <div>
        <strong>
          ${response.stats.unique}
          ${
            response.stats.unique === 1
              ? "resultado encontrado"
              : "resultados encontrados"
          }
        </strong>

        <span>
          ${escapeHtml(progress.provider)} ·
          búsqueda ${currentExpansion}/${progress.totalExpansions} ·
          fuente ${progress.providersCompleted}/${progress.providersTotal}
        </span>
      </div>
    </div>

    ${resultMarkup}
  `);


  bindResultActions();
  bindAuthorResolutionActions();
  searchResultAutoScroll.reveal();

  updateFilterSummary(
    currentFilteredResults.length,
    currentResults.length
  );

  status.textContent =
    `${response.stats.unique} resultados · ` +
    `${progress.provider} · ` +
    `búsqueda ${currentExpansion}/${progress.totalExpansions}`;
}

async function runFederatedSearch(
  query,
  {
    fallbackReason = null
  } = {}
) {
  if (!philosophyMap) {
    return;
  }

  authorPortraitSession.close();
  document.body.classList.remove(
    "author-view"
  );
  document.title =
    "Investigación Filosófica";


  if (currentController) {
    currentController.abort();
  }


  currentController =
    new AbortController();

  const searchController =
    currentController;

  currentResults = [];
  currentResponse = null;
  authorSourceSearch = null;
  currentSearchQuery =
    query;
  resetQwen3Experiment();
  clearAuthorIdentity();
  resetResearchAtlas(
    query
  );


  button.disabled =
    true;

  searchModeButtons
    .forEach(
      item => {
        item.disabled =
          true;
      }
    );

  resultsEl.innerHTML =
    renderSearchLoading();

  resultsEl.setAttribute(
    "aria-busy",
    "true"
  );

  interpretationEl
    .classList
    .add("hidden");

  statsEl
    .classList
    .add("hidden");

  setActiveEngine(
    "federated",
    "working",
    {
      fallback:
        Boolean(
          fallbackReason
        )
    }
  );


  status.textContent =
    fallbackReason
      ? "La búsqueda semántica no respondió; activando el respaldo tradicional…"
      : "Interpretando consulta…";


  try {
    status.textContent =
      "Interpretando consulta e identidad…";

    let authorResolution = {
      status: "pending",
      candidates: [],
      works: []
    };

    const authorResolutionPromise =
      resolveAuthorForQuery(
        query,
        searchController.signal
      );

    authorResolutionPromise.then(
      value => {
        authorResolution = value;

        if (
          currentController ===
            searchController &&
          !searchController.signal
            .aborted
        ) {
          renderAuthorIdentity(
            value
          );
        }
      },
      () => {}
    );

    const depth =
      Number(
        document.querySelector(
          "#search-depth"
        )?.value || 12
      );

    let response =
      await searchPhilosophy(
        query,
        philosophyMap,
        {
          signal:
            searchController.signal,

          maxQueries:
            5,

          openAlex: {
            perPage:
              depth
          },

          crossref: {
            rows:
              depth
          },

          orcid: {
            enabled: true,
            rows: Math.min(depth, 8),
            profilesPerPage: 2,
            preferredAuthorPromise:
              authorResolutionPromise
          },

          onProgress(progress) {
            status.textContent =
              `Buscando ${progress.completed}/${progress.total}: ` +
              `${progress.expansion.query}`;
          },

          onPartialResults(response) {
            if (
              currentController !==
                searchController ||
              searchController.signal
                .aborted
            ) {
              return;
            }


            const augmented =
              augmentWithAuthorResolution(
                response,
                authorResolution
              );

            renderProgressiveSearch(
              augmented,
              augmented.progress
            );
          }
        }
      );


    authorResolution =
      await authorResolutionPromise;


    response =
      augmentWithAuthorResolution(
        response,
        authorResolution
      );


    response.searchMode =
      "federated";

    if (fallbackReason) {
      response.errors = [
        {
          provider:
            "Búsqueda semántica",
          message:
            `${fallbackReason} Se utilizó automáticamente la búsqueda tradicional.`
        },
        ...response.errors
      ];
    }


    currentParsed =
      response.parsed;

    currentResponse =
      response;

    currentResults =
      response.results;

    publishResearchAtlasResponse(
      response,
      "complete"
    );

    resetVisibleLimit();

    if (response.errors.length) {
      console.warn(
        "Errores de fuentes:",
        response.errors
      );
    }

    renderInterpretation(
      response
    );

    renderStats(
      response
    );

    renderFilters(
      response.results
    );

    resetQwen3Experiment();


    status.textContent =
      `${response.stats.unique} resultados únicos` +
      (
        fallbackReason
          ? " · respaldo tradicional"
          : ""
      );

    setActiveEngine(
      "federated",
      "completed",
      {
        fallback:
          Boolean(
            fallbackReason
          )
      }
    );
  } catch (error) {

    if (
      error.name ===
      "AbortError"
    ) {
      return;
    }


    console.error(error);


    status.textContent =
      "La búsqueda no pudo completarse.";


    resultsEl.innerHTML = `
      <div class="error">
        ${escapeHtml(
          error.message
        )}
      </div>
    `;
  } finally {
    if (
      currentController ===
      searchController
    ) {
      button.disabled =
        false;

      searchModeButtons
        .forEach(
          item => {
            item.disabled =
              false;
          }
        );

      resultsEl.removeAttribute(
        "aria-busy"
      );
    }
  }
}


function semanticFallbackReason(
  error
) {
  if (
    error?.status ===
    429
  ) {
    return "El servidor semántico está ocupado o alcanzó su límite temporal.";
  }

  if (
    error?.status ===
    503
  ) {
    return "El índice semántico todavía no está listo.";
  }

  return "El servidor semántico está apagado, dormido o sin conexión.";
}


async function searchSemanticCompanions(
  query,
  limit,
  signal,
  preferredAuthorPromise = null
) {
  try {
    return await searchPhilosophy(
      query,
      philosophyMap,
      {
        signal,
        maxQueries: 3,
        openAlex: {
          enabled: false
        },
        openAlexPhilosophy: {
          enabled: true,
          rows: Math.min(limit, 10)
        },
        cucshFilosofia: {
          enabled: true,
          rows: Math.min(limit, 8)
        },
        crossref: {
          enabled: true,
          rows: Math.min(limit, 8)
        },
        internetArchive: {
          enabled: true,
          rows: Math.min(limit, 8)
        },
        orcid: {
          enabled: true,
          rows: Math.min(limit, 6),
          profilesPerPage: 2,
          preferredAuthorPromise
        }
      }
    );
  } catch (error) {
    if (error?.name === "AbortError") {
      throw error;
    }

    return {
      query,
      parsed: parseQuery(
        query,
        philosophyMap
      ),
      expansions: [],
      results: [],
      errors: [
        {
          provider:
            "Fuentes complementarias",
          message:
            error?.message ||
            "No fue posible ampliar la búsqueda."
        }
      ]
    };
  }
}


async function runSemanticSearch(
  query
) {
  authorPortraitSession.close();
  document.body.classList.remove(
    "author-view"
  );
  document.title =
    "Investigación Filosófica";

  if (currentController) {
    currentController.abort();
  }


  currentController =
    new AbortController();

  const searchController =
    currentController;

  currentResults = [];
  currentResponse = null;
  authorSourceSearch = null;
  currentSearchQuery =
    query;
  resetQwen3Experiment();
  clearAuthorIdentity();
  resetResearchAtlas(
    query
  );


  button.disabled =
    true;

  searchModeButtons
    .forEach(
      item => {
        item.disabled =
          true;
      }
    );

  interpretationEl
    .classList
    .add("hidden");

  statsEl
    .classList
    .add("hidden");

  resultsEl.setAttribute(
    "aria-busy",
    "true"
  );

  setActiveEngine(
    "semantic",
    "working"
  );


  const startedAt =
    Date.now();

  const updateProgress =
    () => {
      if (
        currentController !==
          searchController ||
        searchController.signal
          .aborted
      ) {
        return;
      }

      const elapsedSeconds =
        Math.floor(
          (
            Date.now() -
            startedAt
          ) / 1000
        );

      reconcileResultMarkup(resultsEl, renderSemanticSearchLoading(elapsedSeconds));

      status.textContent =
        `Búsqueda semántica activa · ${elapsedSeconds} s transcurridos`;
    };


  updateProgress();

  const progressTimer =
    window.setInterval(
      updateProgress,
      1000
    );


  try {
    const limit =
      Number(
        document.querySelector(
          "#search-depth"
        )?.value || 12
      );

    const semanticFilters =
      buildSemanticSearchFilters();

    const authorResolutionPromise =
      resolveAuthorForQuery(
        query,
        searchController.signal
      );

    authorResolutionPromise.then(
      value => {
        if (
          currentController ===
            searchController &&
          !searchController.signal
            .aborted
        ) {
          renderAuthorIdentity(
            value
          );
        }
      },
      () => {}
    );

    const [
      rawSemanticResponse,
      authorResolution,
      federatedResponse
    ] = await Promise.all([
      searchPublicSemantic(
        query,
        {
          limit,
          filters:
            semanticFilters,
          signal:
            searchController.signal
        }
      ),
      authorResolutionPromise,
      searchSemanticCompanions(
        query,
        limit,
        searchController.signal,
        authorResolutionPromise
      )
    ]);


    const semanticResponse =
      await enrichResultsWithRemoteAuthors(
        rawSemanticResponse,
        {
          signal:
            searchController.signal
        }
      );


    const combinedResponse =
      combineSemanticWithFederated(
        semanticResponse,
        federatedResponse,
        {
          externalLimit: limit
        }
      );


    const response =
      augmentWithAuthorResolution(
        combinedResponse,
        authorResolution
      );


    if (
      currentController !==
        searchController ||
      searchController.signal
        .aborted
    ) {
      return;
    }


    currentParsed =
      response.parsed;

    currentResponse =
      response;

    currentResults =
      response.results;

    publishResearchAtlasResponse(
      response,
      "complete"
    );

    resetVisibleLimit();

    renderInterpretation(
      response
    );

    renderStats(
      response
    );

    renderFilters(
      response.results
    );

    resetQwen3Experiment();

    status.textContent =
      `${response.stats.unique} resultados híbridos · corpus propio + fuentes académicas`;

    semanticAvailability =
      "available";
    semanticAvailabilityCheckedAt =
      Date.now();

    setActiveEngine(
      "semantic",
      "completed"
    );
  } catch (error) {
    if (
      error.name ===
      "AbortError"
    ) {
      return;
    }


    console.warn(
      "Búsqueda semántica no disponible; se activa el respaldo tradicional.",
      error
    );

    if (
      error?.status !==
      429
    ) {
      semanticAvailability =
        "unavailable";
      semanticDocumentCount =
        null;
    }

    semanticAvailabilityCheckedAt =
      Date.now();

    renderSearchEngineIndicator();

    window.clearInterval(
      progressTimer
    );

    await runFederatedSearch(
      query,
      {
        fallbackReason:
          semanticFallbackReason(
            error
          )
      }
    );
  } finally {
    window.clearInterval(
      progressTimer
    );

    if (
      currentController ===
      searchController
    ) {
      button.disabled =
        false;

      searchModeButtons
        .forEach(
          item => {
            item.disabled =
              false;
          }
        );

      resultsEl.removeAttribute(
        "aria-busy"
      );
    }
  }
}


function selectSearchMode(
  mode
) {
  selectedSearchMode =
    mode === "semantic"
      ? "semantic"
      : "federated";

  searchModeButtons
    .forEach(
      item => {
        const active =
          item.dataset.searchMode ===
          selectedSearchMode;

        item.classList.toggle(
          "is-active",
          active
        );

        item.setAttribute(
          "aria-pressed",
          String(active)
        );
      }
    );

  setActiveEngine(
    selectedSearchMode,
    "selected"
  );

  syncFiltersToSearchMode(
    selectedSearchMode
  );

  if (
    selectedSearchMode ===
    "semantic"
  ) {
    searchModeNote.textContent =
      "Busca por significado en 451.823 documentos y amplía con Crossref, ORCID, Internet Archive y Biblioteca UdeG; no usa la API de OpenAlex ni el reranker.";

    input.placeholder =
      "Ej. ¿Qué relación hay entre lógica y ontología en Quine?";

    void refreshSemanticAvailability();

    return;
  }

  searchModeNote.textContent =
    "Consulta fuentes académicas en vivo.";

  input.placeholder =
    "Ej. libertad en Kant";
}


form.addEventListener(
  "submit",
  event => {
    event.preventDefault();

    const query =
      input.value.trim();

    if (!query) {
      return;
    }

    if (
      !validateSearchFilterRange()
    ) {
      return;
    }
    researchWorkspace
      ?.classList
      .remove(
        "hidden"
      );

    searchResultAutoScroll.arm();

    if (
      selectedSearchMode ===
      "semantic"
    ) {
      runSemanticSearch(
        query
      );

      return;
    }

    runFederatedSearch(
      query
    );
  }
);


searchModeButtons
  .forEach(
    item => {
      item.addEventListener(
        "click",
        () => {
          selectSearchMode(
            item.dataset.searchMode
          );
        }
      );
    }
  );


window.addEventListener(
  "focus",
  () => {
    void refreshSemanticAvailability();
  }
);


document.addEventListener(
  "visibilitychange",
  () => {
    if (
      document.visibilityState ===
      "visible"
    ) {
      void refreshSemanticAvailability();
    }
  }
);


bindSearchFilters();
syncFiltersToSearchMode(
  selectedSearchMode
);


renderSearchEngineIndicator();
void refreshSemanticAvailability({
  force:
    true
});


if (qwen3OptIn) {
  qwen3Experiment
    .classList
    .remove("hidden");

  qwen3Start
    .addEventListener(
      "click",
      runQwen3Rerank
    );

  qwen3Cancel
    .addEventListener(
      "click",
      () => {
        qwen3Progress.textContent =
          "Cancelación solicitada; terminará después de la operación actual.";

        qwen3Controller
          ?.abort();
      }
    );

  resetQwen3Experiment();
}


/**
 * Private library deep link: recover a real federated record and invoke
 * exactly the same "Ver ficha" renderer used by ordinary search results.
 * Never substitute a loosely similar title or create provenance that was
 * not returned by the public search engine.
 */
async function openSavedPublicRecord(request) {
  if (request.privateRecord) {
    // This ID is resolved only under the verified account's own library.
    // Never fall back to a federated title search or another person's record.
    try {
      if (!request.savedId) throw new Error("invalid-saved-record");
      const [{ auth, firebaseReady, persistenceReady }, { getLibraryWork }] = await Promise.all([
        import("./firebase-client.js"),
        import("./user-data.js?v=20261127-saved-record-v1")
      ]);
      if (!firebaseReady() || !auth) throw new Error("account-unavailable");
      await persistenceReady;
      await auth.authStateReady();
      const user = auth.currentUser;
      if (!user?.emailVerified) throw new Error("verified-session-required");
      const saved = await getLibraryWork(user.uid, request.savedId);
      if (auth.currentUser?.uid !== user.uid) throw new Error("session-changed");
      const original = restoreSavedPublicRecord(saved);
      if (!original) throw new Error("saved-record-unavailable");
      status.textContent = "";
      markVerifiedAuthHint();
      openRecord(original, saved);
    } catch (error) {
      console.warn("No se pudo abrir el registro guardado.", error);
      researchWorkspace?.classList.remove("hidden");
      status.textContent = "No se pudo abrir esta ficha guardada. Compruebe su sesión y que la obra siga en su biblioteca.";
      const notice = document.createElement("div");
      notice.className = "record-deeplink-unresolved";
      notice.setAttribute("role", "status");
      const back = document.createElement("a");
      back.href = "./perfil.html";
      back.textContent = "Volver a mi biblioteca";
      notice.append("No se ha iniciado ninguna búsqueda. ", back);
      resultsEl.prepend(notice);
    }
    return;
  }
  const query = request.title || request.doi;
  if (!query) return;

  input.value = query;
  researchWorkspace?.classList.remove("hidden");
  status.textContent = "Recuperando la ficha bibliográfica del motor público…";

  await runFederatedSearch(query);

  const original = findExactRecordForDeepLink(
    request,
    currentResponse?.results || currentResults
  );

  if (original) {
    openRecord(original);
    return;
  }

  const notice = document.createElement("div");
  notice.className = "record-deeplink-unresolved";
  notice.setAttribute("role", "status");
  notice.textContent =
    "No se encontró una coincidencia bibliográfica exacta para abrir la ficha. " +
    "Puede revisar los resultados de esta búsqueda y abrir el registro correcto desde «Ver ficha».";
  resultsEl.prepend(notice);
  status.textContent =
    "No se pudo verificar el registro exacto; mostramos la búsqueda sin abrir otra obra.";
}

try {
  const authorRequest =
    authorWorksRequestFromLocation(
      window.location.search
    );
  const recordRequest =
    recordRequestFromLocation(
      window.location.search
    );

  if (recordRequest?.privateRecord && !authorRequest) {
    // Opening an exact saved record must not depend on public catalog readiness.
    await openSavedPublicRecord(recordRequest);
    void loadMap().then(map => { philosophyMap = map; }).catch(console.error);
  } else {
    philosophyMap = await loadMap();

  if (authorRequest) {
    researchWorkspace
      ?.classList
      .remove("hidden");

    await openExclusiveAuthorByName(
      authorRequest.name,
      null,
      authorRequest
    );
  } else if (recordRequest) {
    await openSavedPublicRecord(recordRequest);
  } else {
    status.textContent =
      "";
  }
  }
} catch (error) {
  console.error(error);

  status.textContent =
    "No se pudo iniciar el motor.";
}


recordModal
  ?.addEventListener(
    "click",
    event => {
      if (
        event.target
          .closest(
            "[data-close-record]"
          )
      ) {
        closeRecord();
      }
    }
  );


udegModal
  ?.addEventListener(
    "click",
    event => {
      if (
        event.target
          .closest(
            "[data-close-udeg]"
          )
      ) {
        closeUdegPopup();
      }
    }
  );


document.addEventListener(
  "keydown",
  event => {
    if (
      event.key !==
      "Escape" || document.querySelector("dialog.work-save-dialog[open]")
    ) {
      return;
    }


    if (
      udegModal &&
      !udegModal
        .classList
        .contains(
          "hidden"
        )
    ) {
      closeUdegPopup();
      return;
    }


    if (
      recordModal &&
      !recordModal
        .classList
        .contains(
          "hidden"
        )
    ) {
      closeRecord();
    }
  }
);
