// Phase 05: offline recovery orchestration. No network, writes or production enablement.
import { resolveDialnetCandidates, MATCH_POLICY_VERSION } from "./dialnet-contrast.js";
import { buildDialnetSearchUrl, isDialnetRecoveryArticle } from "./dialnet-search.js?v=20261130-all-types-v1";

export const RECOVERY_POLICY = "dialnet-recovery-v1";
const DAY = 86400000;
const MAX_CANDIDATES = 200;
const HEALTH_TTL = {registered: 7*DAY, "registered-no-values": DAY,
  "not-found-observed": DAY, "temporary-failure": 15*60000,
  restricted: 60*60000, unknown: 15*60000};
const DOI_PREFIX = /^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i;
const str = v => typeof v === "string" ? v.trim() : "";
function doiKey(value) {
  const v = str(value).replace(DOI_PREFIX, "");
  return /^10\.\d{4,9}\/[^\s\x00-\x1f\x7f]+$/u.test(v) && v.length <= 2048 &&
    !v.split("/").some(s => s === "." || s === "..") ? v.toLowerCase() : null;
}
function instant(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? Date.parse(value) : NaN;
}
function fresh(value, now, ttl) {
  const ms = instant(value);
  return Number.isFinite(ms) && ms <= now && now - ms <= ttl;
}
function publicUrl(value) {
  return typeof value === "string" && /^https:\/\/dialnet\.unirioja\.es\/servlet\/articulo\?codigo=\d{1,20}$/.test(value);
}
function health(work, obs, now) {
  if (work?.doi == null || (typeof work.doi === "string" && !work.doi.trim())) return {state:"missing"};
  const key = doiKey(work.doi);
  if (!key) return {state:"invalid-or-unsupported"};
  if (obs?.policy !== "doi-health-v1" || obs.provider !== "doi.org" || doiKey(obs.doi) !== key ||
      !Object.hasOwn(HEALTH_TTL,obs.state) || !fresh(obs.observed_at,now,HEALTH_TTL[obs.state]))
    return {state:"unchecked"};
  if (obs.state === "not-found-observed" && (obs.http_status !== 404 || obs.handle_code !== 100))
    return {state:"unchecked"};
  if (obs.state === "registered" && (obs.http_status !== 200 || obs.handle_code !== 1))
    return {state:"unchecked"};
  if (obs.state === "registered-no-values" && (obs.http_status !== 200 || obs.handle_code !== 200))
    return {state:"unchecked"};
  return {state:obs.state,observedAt:obs.observed_at};
}
function recoveryReason(state) {
  return {missing:"missing-doi", "invalid-or-unsupported":"unsupported-doi",
    "not-found-observed":"resolver-not-found", "registered-no-values":"resolver-no-values",
    "temporary-failure":"temporary-resolver-failure", restricted:"resolver-restricted",
    registered:"alternative-access", unchecked:"resolver-unchecked", unknown:"resolver-unknown"}[state];
}
function reviewMatches(review, work, record, match, snapshot, now) {
  // Review is only accepted from a caller-controlled curated manifest, not from
  // external record metadata or user notes. Bind to exact revision and work ID.
  return review?.policy === RECOVERY_POLICY && review.decision === "confirmed" &&
    typeof work.id === "string" && Boolean(work.id.trim()) && review.workId === work.id &&
    review.workFingerprint === workFingerprint(work) &&
    review.candidateId === match.candidateId && review.recordUrl === match.recordUrl &&
    typeof record.datestamp === "string" && Boolean(record.datestamp) &&
    review.candidateDatestamp === record.datestamp &&
    review.candidateFingerprint === candidateFingerprint(record) &&
    review.snapshotId === snapshot.id && review.matchPolicy === MATCH_POLICY_VERSION &&
    typeof review.reviewer === "string" && Boolean(review.reviewer.trim()) &&
    fresh(review.reviewedAt,now,90*DAY) && instant(review.reviewedAt) >= instant(snapshot.observedAt);
}
function workFingerprint(work) {
  // Canonical revision binding, not a cryptographic signature or authorization.
  return JSON.stringify([work.id, work.type, work.title, work.doi ?? null, work.year ?? null,
    work.journal ?? work.venue ?? null, (Array.isArray(work.authors)?work.authors:[]).map(a=>typeof a==="string"?a:a?.name??null),
    (Array.isArray(work.titleVariants)?work.titleVariants:[]).map(v=>typeof v==="string"?v:v?.title??null)]);
}
function candidateFingerprint(record) {
  const m = record.metadata || {};
  return JSON.stringify([record.oai_id, record.datestamp, record.record_url, record.record_url_candidates,
    m.title, m.creator, m.date, m.source, m.identifier, m.type]);
}
export function dialnetReviewBinding(work, record) {
  return {workFingerprint:workFingerprint(work), candidateFingerprint:candidateFingerprint(record)};
}

export function planDialnetRecovery(work, {snapshot=null, doiObservation=null, reviews=[],
    allowReviewedLinks=false, now=Date.now()}={}) {
  if (!Number.isFinite(now)) throw new TypeError("Invalid observation time");
  const searchUrl = buildDialnetSearchUrl(work);
  const doiHealth = health(work,doiObservation,now);
  const result = {policy:RECOVERY_POLICY, doiHealth, reason:recoveryReason(doiHealth.state),
    searchUrl, status:searchUrl?"search-only":"unsupported", recordUrl:null, candidate:null,
    publisherAccess:"unchecked", fullText:"unknown", evaluations:[]};
  if (!searchUrl || !isDialnetRecoveryArticle(work)) return result;
  // Snapshot is supplied by an authorized local index, not live client requests.
  // A partial/truncated candidate batch cannot establish uniqueness.
  if (snapshot?.provider !== "dialnet" || snapshot.schemaVersion !== 1 ||
      typeof snapshot.id !== "string" || !snapshot.id.trim() ||
      !fresh(snapshot.observedAt,now,30*DAY) || snapshot.complete !== true ||
      !Array.isArray(snapshot.records) || snapshot.records.length > MAX_CANDIDATES) return result;
  const records = snapshot.records;
  const ids = records.map(r=>str(r?.oai_id));
  if (ids.some(id=>!id) || new Set(ids).size !== ids.length) {
    result.status="ambiguous"; return result;
  }
  const resolution = resolveDialnetCandidates(work,records);
  result.evaluations=resolution.evaluations;
  if (resolution.status !== "strong-candidate") {
    result.status=resolution.status;
    return result;
  }
  const match=resolution.candidate;
  const record=records.find(r=>r.oai_id===match.candidateId);
  result.status="strong-candidate";
  // No direct links from unreviewed candidates, including in the summary.
  // Evaluations are internal diagnostics, not UI actions.
  result.candidate={id:match.candidateId,score:match.score,evidence:[...match.evidence]};
  if (allowReviewedLinks !== true || !record || !publicUrl(match.recordUrl) ||
      !Array.isArray(reviews)) return result;
  const relevant=reviews.filter(r=>r?.workId===work.id && r?.candidateId===match.candidateId);
  if (relevant.length!==1 || !reviewMatches(relevant[0],work,record,match,snapshot,now)) return result;
  result.status="reviewed-record";
  result.recordUrl=match.recordUrl;
  result.reviewedAt=relevant[0].reviewedAt;
  return result;
}
