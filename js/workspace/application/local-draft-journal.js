import {validBlockId,validateScope} from "../domain/block-schema.js";
import {readRecoveryDrafts} from "./draft-recovery.js";
import {readLocalStructure} from "./local-structure-recovery.js";
import {readLocalEditorCandidate} from "./local-editor-candidate.js";
import {equalRepositoryPayload as equal,repositoryFail as fail} from "./workspace-repository-contract.js";
export const DRAFT_JOURNAL_BYTES=5*1024*1024;
export const DRAFT_REVIEW_AGE_MS=7*24*60*60*1000;
const shape=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const bytes=s=>new TextEncoder().encode(s).length;
const rev=n=>Number.isSafeInteger(n)&&n>=1;
const time=n=>Number.isSafeInteger(n)&&n>=0;
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const scopeKey=s=>JSON.stringify([s.scopeKind,s.projectId??null]);
const keyOf=(scope,pageId,sessionId)=>JSON.stringify([scopeKey(scope),pageId,sessionId]);
const checkId=id=>{if(!validBlockId(id))fail("INVALID","Identidad de recuperación inválida.");};
function decodePending(snapshot,scope,pageId){
  if(!shape(snapshot,["schemaVersion","pageId","scope","blocks"])||snapshot.schemaVersion!==1||snapshot.pageId!==pageId||!equal(snapshot.scope,scope)||!Array.isArray(snapshot.blocks)||!snapshot.blocks.length||snapshot.blocks.length>500)fail("INVALID","Borrador local incompatible.");
  const ids=new Set();
  const drafts=snapshot.blocks.map(b=>{
    if(!shape(b,["blockId","baseRevision","type","typeVersion","confirmed","draft","operation","state"])||ids.has(b.blockId))fail("INVALID","Bloque local duplicado o inválido.");
    ids.add(b.blockId);
    return {sourcePageId:pageId,sourceBlockId:b.blockId,pageId,blockId:b.blockId,type:b.type,typeVersion:b.typeVersion,baseRevision:b.baseRevision,confirmed:b.confirmed,draft:b.draft,originalOperation:b.operation,originalState:b.state};
  });
  const evidence={sourceScope:scope,targetScope:scope,requiresReview:true,uncertain:null,drafts};
  return freeze({...evidence,drafts:readRecoveryDrafts(evidence,scope)});
}
const snapshotKind=s=>s?.kind==="structure"?"structure":s?.kind==="editorCandidate"?"editorCandidate":"text";
function decodeEvidence(snapshot,scope,pageId){
  switch(snapshotKind(snapshot)){
    case "structure":return readLocalStructure(snapshot,scope,pageId);
    case "editorCandidate":return readLocalEditorCandidate(snapshot,scope,pageId);
    default:return decodePending(snapshot,scope,pageId);
  }
}
function decodeAccount(raw,uid,decoded){
  if(raw===null)return {schemaVersion:1,uid,entries:[]};
  if(typeof raw!=="string"||bytes(raw)>DRAFT_JOURNAL_BYTES)fail("INVALID","Registro local no legible.");
  let data;try{data=JSON.parse(raw);}catch{fail("INVALID","Registro local no legible.");}
  if(!(shape(data,["schemaVersion","uid","entries"])||shape(data,["schemaVersion","uid","entries","policy"]))||data.schemaVersion!==1||data.uid!==uid||!Array.isArray(data.entries)||data.entries.length>500)fail("INVALID","Registro local incompatible.");
  if(Object.hasOwn(data,"policy")&&(!shape(data.policy,["epoch","enabled"])||!validBlockId(data.policy.epoch)||typeof data.policy.enabled!=="boolean"))fail("INVALID","Política local incompatible.");
  const keys=new Set(),versions=new Set();
  for(const e of data.entries){
    if(!shape(e,["scope","pageId","sessionId","revision","versionId","updatedAt","snapshot"])||!rev(e.revision)||!validBlockId(e.versionId)||!time(e.updatedAt))fail("INVALID","Entrada local inválida.");
    validateScope(e.scope);checkId(e.pageId);checkId(e.sessionId);
    const k=keyOf(e.scope,e.pageId,e.sessionId);
    if(keys.has(k)||versions.has(e.versionId))fail("INVALID","Entrada local duplicada.");keys.add(k);versions.add(e.versionId);
    const evidence=decodeEvidence(e.snapshot,e.scope,e.pageId);
    decoded?.set(e,evidence);
  }
  return data;
}
function packAccount(data,result){
  const next=JSON.stringify(data);
  if(bytes(next)>DRAFT_JOURNAL_BYTES||data.entries.length>500)fail("LIMIT","Límite local alcanzado; conserve o exporte su borrador.");
  return {next,result};
}
// Port transact(uid, decide) must atomically read and replace one account.
// decide(raw|null) is synchronous and returns {next: string|null, result}.
// The port resolves only after commit. No cross-account enumeration.
export function createLocalDraftJournal({port,uid,scope,sessionId,enabled=false,isAuthorized,now=()=>Date.now(),allocateVersionId=()=>globalThis.crypto.randomUUID(),consentEpoch=null}){
  checkId(uid);checkId(sessionId);
  const owner=freeze({...validateScope(scope)});
  if((consentEpoch!==null&&!validBlockId(consentEpoch))||typeof enabled!=="boolean"||typeof isAuthorized!=="function"||typeof now!=="function"||typeof allocateVersionId!=="function"||typeof port?.transact!=="function")fail("INVALID","Configuración local inválida.");
  let closed=false;
  function guard(){if(closed||!enabled||isAuthorized(uid,owner)!==true)fail("READ_ONLY","Recuperación local no autorizada.");}
  function run(decide){
    guard();
    return port.transact(uid,raw=>{
      guard();const decoded=new Map(),data=decodeAccount(raw,uid,decoded);
      if(data.policy?(!data.policy.enabled||data.policy.epoch!==consentEpoch):consentEpoch!==null)fail("READ_ONLY","Consentimiento local revocado o no vigente.");
      return decide(data,raw,decoded);
    });
  }
  const pack=packAccount;
  function saveSnapshot(snapshot,{expectedRevision=0,expectedVersionId=null}={},kind="text"){
    guard();
    if(!validBlockId(snapshot?.pageId)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||(expectedRevision===0?expectedVersionId!==null:!validBlockId(expectedVersionId)))fail("INVALID","Revisión local inválida.");
    const pageId=snapshot.pageId;
    // Copy at invocation, so a later edit cannot mutate queued evidence.
    if(snapshotKind(snapshot)!==kind)fail("INVALID","Tipo de evidencia incorrecto.");
    decodeEvidence(snapshot,owner,pageId);
    const copy=JSON.parse(JSON.stringify(snapshot));
    return run(data=>{
      const k=keyOf(owner,pageId,sessionId),index=data.entries.findIndex(e=>keyOf(e.scope,e.pageId,e.sessionId)===k),old=data.entries[index];
      if((old?.revision??0)!==expectedRevision||(old?.versionId??null)!==expectedVersionId||old&&snapshotKind(old.snapshot)!==kind)fail("CONFLICT","El borrador local cambió.");
      if(expectedRevision===Number.MAX_SAFE_INTEGER)fail("LIMIT","Revisión local agotada.");
      const updatedAt=now();if(!time(updatedAt))fail("INVALID","Fecha local inválida.");
      const versionId=allocateVersionId();checkId(versionId);
      if(versionId===expectedVersionId||data.entries.some(e=>e.versionId===versionId))fail("INVALID","Identidad de versión local repetida.");
      const entry={scope:owner,pageId,sessionId,revision:expectedRevision+1,versionId,updatedAt,snapshot:copy};
      if(index<0)data.entries.push(entry);else data.entries[index]=entry;
      return pack(data,freeze({pageId,sessionId,revision:entry.revision,versionId,updatedAt}));
    });
  }
  function save(snapshot,options){return saveSnapshot(snapshot,options,"text");}
  // Structural operations have a dedicated session ID and are immutable.
  // Never store one under the text coordinator's session identity.
  function saveStructure(snapshot){return saveSnapshot(snapshot,{},"structure");}
  // A candidate coordinator owns a separate session and updates by CAS.
  function saveEditorCandidate(snapshot,options){return saveSnapshot(snapshot,options,"editorCandidate");}
  function list(pageId){
    checkId(pageId);
    return run((data,raw,decoded)=>{
      const at=now();if(!time(at))fail("INVALID","Fecha local inválida.");
      const entries=data.entries.filter(e=>equal(e.scope,owner)&&e.pageId===pageId&&snapshotKind(e.snapshot)==="text").map(e=>freeze({pageId,sessionId:e.sessionId,revision:e.revision,versionId:e.versionId,updatedAt:e.updatedAt,reviewAgeExceeded:at-e.updatedAt>=DRAFT_REVIEW_AGE_MS,evidence:decoded.get(e)}));
      return {next:raw,result:freeze(entries)};
    });
  }
  function listStructures(pageId){
    checkId(pageId);
    return run((data,raw,decoded)=>{
      const entries=data.entries.filter(e=>equal(e.scope,owner)&&e.pageId===pageId&&e.snapshot.kind==="structure").map(e=>freeze({pageId,sessionId:e.sessionId,revision:e.revision,versionId:e.versionId,updatedAt:e.updatedAt,evidence:decoded.get(e)}));
      return {next:raw,result:freeze(entries)};
    });
  }
  function listEditorCandidates(pageId){
    checkId(pageId);
    return run((data,raw,decoded)=>{
      const entries=data.entries.filter(e=>equal(e.scope,owner)&&e.pageId===pageId&&snapshotKind(e.snapshot)==="editorCandidate").map(e=>freeze({pageId,sessionId:e.sessionId,revision:e.revision,versionId:e.versionId,updatedAt:e.updatedAt,evidence:decoded.get(e)}));
      return {next:raw,result:freeze(entries)};
    });
  }
  // Explicitly reviewed deletion only, or caller-verified confirmation.
  // CAS prevents a late acknowledgement from deleting a newer draft.
  function removeSnapshot({pageId,sourceSessionId,expectedRevision,expectedVersionId,reason},kind="text"){
    checkId(pageId);checkId(sourceSessionId);
    if(!rev(expectedRevision)||!validBlockId(expectedVersionId)||!["discardReviewed","confirmedByCaller"].includes(reason))fail("INVALID","Eliminación local no autorizada.");
    return run(data=>{
      const k=keyOf(owner,pageId,sourceSessionId),i=data.entries.findIndex(e=>keyOf(e.scope,e.pageId,e.sessionId)===k);
      if(i<0||data.entries[i].revision!==expectedRevision||data.entries[i].versionId!==expectedVersionId||snapshotKind(data.entries[i].snapshot)!==kind)fail("CONFLICT","El borrador local cambió.");
      data.entries.splice(i,1);
      return data.entries.length||data.policy?pack(data,true):{next:null,result:true};
    });
  }
  function remove(command){return removeSnapshot(command,"text");}
  function removeStructure(command){return removeSnapshot(command,"structure");}
  function removeEditorCandidate(command){
    if(command?.reason!=="discardReviewed")fail("INVALID","Candidato sin confirmación de descarte.");
    return removeSnapshot(command,"editorCandidate");
  }
  return Object.freeze({save,list,remove,saveStructure,listStructures,removeStructure,saveEditorCandidate,listEditorCandidates,removeEditorCandidate,close(){closed=true;}});
}

// Account-local consent and deletion controller. This port is intentionally
// independent of Firebase Auth; the host must supply a current authorization
// decision for the exact UID and target (including recent auth for cleanup).
// The persisted epoch fences every cooperative journal on this origin.
export function createLocalDraftLifecycle({port,uid,isAuthorized,allocateEpoch=()=>globalThis.crypto.randomUUID()}){
  checkId(uid);
  if(typeof port?.transact!=="function"||typeof isAuthorized!=="function"||typeof allocateEpoch!=="function")fail("INVALID","Ciclo local inválido.");
  let closed=false;
  const account=Object.freeze({kind:"account"});
  function normalizeTarget(target){
    if(shape(target,["kind"])&&target.kind==="account")return account;
    if(shape(target,["kind","scope"])&&target.kind==="scope")return freeze({kind:"scope",scope:{...validateScope(target.scope)}});
    fail("INVALID","Ámbito de limpieza inválido.");
  }
  function guard(target){if(closed||isAuthorized(uid,target)!==true)fail("READ_ONLY","Gestión local no autorizada.");}
  function run(target,decide){
    guard(target);
    return port.transact(uid,raw=>{guard(target);const decoded=new Map();return decide(decodeAccount(raw,uid,decoded),raw,decoded);});
  }
  function nextPolicy(data,enabled){
    const epoch=allocateEpoch();checkId(epoch);
    if(epoch===data.policy?.epoch)fail("INVALID","Identidad de consentimiento repetida.");
    return {epoch,enabled};
  }
  function policy(data){return Object.freeze({enabled:data.policy?.enabled??false,epoch:data.policy?.epoch??null});}
  const matches=(entry,target)=>target.kind==="account"||equal(entry.scope,target.scope);
  function manifest(data,target){
    const entries=data.entries.filter(e=>matches(e,target)).map(e=>({
      scope:e.scope,pageId:e.pageId,sessionId:e.sessionId,revision:e.revision,versionId:e.versionId,...(snapshotKind(e.snapshot)==="structure"?{kind:"structure",blocks:e.snapshot.changes.length}:snapshotKind(e.snapshot)==="editorCandidate"?{kind:"editorCandidate",blocks:e.snapshot.fragments.length}:{blocks:e.snapshot.blocks.length})
    }));
    return freeze({target,policy:policy(data),entries});
  }
  function inspect(){
    return run(account,(data,raw)=>({next:raw,result:policy(data)}));
  }
  function activate({expectedEpoch=null,confirmed=false}={}){
    if(confirmed!==true||(expectedEpoch!==null&&!validBlockId(expectedEpoch)))fail("INVALID","Confirme la recuperación en este dispositivo.");
    return run(account,data=>{
      if((data.policy?.epoch??null)!==expectedEpoch)fail("CONFLICT","El consentimiento local cambió.");
      // Explicit opt-in may join the current epoch; a revoked epoch is never reused.
      if(!data.policy?.enabled)data.policy=nextPolicy(data,true);
      return packAccount(data,policy(data));
    });
  }
  function preview(target){
    const normalized=normalizeTarget(target);
    return run(normalized,(data,raw,decoded)=>{
      const plan=manifest(data,normalized);
      // Evidence is returned only for the authorized target, not other scopes.
      const evidence=freeze(data.entries.filter(e=>matches(e,normalized)).map(e=>({
        scope:e.scope,pageId:e.pageId,sessionId:e.sessionId,revision:e.revision,versionId:e.versionId,updatedAt:e.updatedAt,
        evidence:decoded.get(e)
      })));
      return {next:raw,result:freeze({plan,evidence})};
    });
  }
  // Retain is a device/account-wide opt-out. Purge always revokes the account
  // epoch too, so an old writer cannot recreate a purged project on this origin.
  // The caller must quiesce in-memory controllers and offer export first.
  function finalize(plan,{choice,confirmed=false}={}){
    if(confirmed!==true||!["retain","purge"].includes(choice))fail("INVALID","Confirme la decisión sobre las copias locales.");
    const target=normalizeTarget(plan?.target);
    if(choice==="retain"&&target.kind!=="account")fail("INVALID","Desactive la recuperación para toda la cuenta.");
    // Scope cleanup revokes the global epoch; require account authorization too.
    guard(account);
    const approved=JSON.parse(JSON.stringify(plan));
    return run(target,data=>{
      guard(account);
      if(!equal(approved,manifest(data,target)))fail("CONFLICT","Las copias cambiaron; revise nuevamente.");
      const count=data.entries.filter(e=>matches(e,target)).length;
      if(choice==="purge")data.entries=data.entries.filter(e=>!matches(e,target));
      data.policy=nextPolicy(data,false);
      return packAccount(data,Object.freeze({status:"confirmed",removed:choice==="purge"?count:0,retained:data.entries.length,policy:policy(data)}));
    });
  }
  return Object.freeze({inspect,activate,preview,finalize,close(){closed=true;}});
}
