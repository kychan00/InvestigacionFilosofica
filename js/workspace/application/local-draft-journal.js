import {validBlockId,validateScope} from "../domain/block-schema.js";
import {readRecoveryDraft} from "./draft-recovery.js";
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
  return freeze({...evidence,drafts:drafts.map(d=>readRecoveryDraft(evidence,d.blockId,scope))});
}
function decodeAccount(raw,uid){
  if(raw===null)return {schemaVersion:1,uid,entries:[]};
  if(typeof raw!=="string"||bytes(raw)>DRAFT_JOURNAL_BYTES)fail("INVALID","Registro local no legible.");
  let data;try{data=JSON.parse(raw);}catch{fail("INVALID","Registro local no legible.");}
  if(!shape(data,["schemaVersion","uid","entries"])||data.schemaVersion!==1||data.uid!==uid||!Array.isArray(data.entries)||data.entries.length>500)fail("INVALID","Registro local incompatible.");
  const keys=new Set();
  for(const e of data.entries){
    if(!shape(e,["scope","pageId","sessionId","revision","versionId","updatedAt","snapshot"])||!rev(e.revision)||!validBlockId(e.versionId)||!time(e.updatedAt))fail("INVALID","Entrada local inválida.");
    validateScope(e.scope);checkId(e.pageId);checkId(e.sessionId);
    const k=keyOf(e.scope,e.pageId,e.sessionId);
    if(keys.has(k))fail("INVALID","Entrada local duplicada.");keys.add(k);
    decodePending(e.snapshot,e.scope,e.pageId);
  }
  return data;
}
// Port transact(uid, decide) must atomically read and replace one account.
// decide(raw|null) is synchronous and returns {next: string|null, result}.
// The port resolves only after commit. No cross-account enumeration.
export function createLocalDraftJournal({port,uid,scope,sessionId,enabled=false,isAuthorized,now=()=>Date.now(),allocateVersionId=()=>globalThis.crypto.randomUUID()}){
  checkId(uid);checkId(sessionId);
  const owner=freeze({...validateScope(scope)});
  if(typeof enabled!=="boolean"||typeof isAuthorized!=="function"||typeof now!=="function"||typeof allocateVersionId!=="function"||typeof port?.transact!=="function")fail("INVALID","Configuración local inválida.");
  let closed=false;
  function guard(){if(closed||!enabled||isAuthorized(uid,owner)!==true)fail("READ_ONLY","Recuperación local no autorizada.");}
  function run(decide){
    guard();
    return port.transact(uid,raw=>{guard();return decide(decodeAccount(raw,uid),raw);});
  }
  const pack=(data,result)=>{
    const next=JSON.stringify(data);
    if(bytes(next)>DRAFT_JOURNAL_BYTES||data.entries.length>500)fail("LIMIT","Límite local alcanzado; conserve o exporte su borrador.");
    return {next,result};
  };
  function save(snapshot,{expectedRevision=0,expectedVersionId=null}={}){
    guard();
    if(!validBlockId(snapshot?.pageId)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||(expectedRevision===0?expectedVersionId!==null:!validBlockId(expectedVersionId)))fail("INVALID","Revisión local inválida.");
    const pageId=snapshot.pageId;
    // Copy at invocation, so a later edit cannot mutate queued evidence.
    decodePending(snapshot,owner,pageId);
    const copy=JSON.parse(JSON.stringify(snapshot));
    return run(data=>{
      const k=keyOf(owner,pageId,sessionId),index=data.entries.findIndex(e=>keyOf(e.scope,e.pageId,e.sessionId)===k),old=data.entries[index];
      if((old?.revision??0)!==expectedRevision||(old?.versionId??null)!==expectedVersionId)fail("CONFLICT","El borrador local cambió.");
      if(expectedRevision===Number.MAX_SAFE_INTEGER)fail("LIMIT","Revisión local agotada.");
      const updatedAt=now();if(!time(updatedAt))fail("INVALID","Fecha local inválida.");
      const versionId=allocateVersionId();checkId(versionId);
      if(versionId===expectedVersionId||data.entries.some(e=>e.versionId===versionId))fail("INVALID","Identidad de versión local repetida.");
      const entry={scope:owner,pageId,sessionId,revision:expectedRevision+1,versionId,updatedAt,snapshot:copy};
      if(index<0)data.entries.push(entry);else data.entries[index]=entry;
      return pack(data,freeze({pageId,sessionId,revision:entry.revision,versionId,updatedAt}));
    });
  }
  function list(pageId){
    checkId(pageId);
    return run((data,raw)=>{
      const at=now();if(!time(at))fail("INVALID","Fecha local inválida.");
      const entries=data.entries.filter(e=>equal(e.scope,owner)&&e.pageId===pageId).map(e=>freeze({pageId,sessionId:e.sessionId,revision:e.revision,versionId:e.versionId,updatedAt:e.updatedAt,reviewAgeExceeded:at-e.updatedAt>=DRAFT_REVIEW_AGE_MS,evidence:decodePending(e.snapshot,owner,pageId)}));
      return {next:raw,result:freeze(entries)};
    });
  }
  // Explicitly reviewed deletion only, or caller-verified confirmation.
  // CAS prevents a late acknowledgement from deleting a newer draft.
  function remove({pageId,sourceSessionId,expectedRevision,expectedVersionId,reason}){
    checkId(pageId);checkId(sourceSessionId);
    if(!rev(expectedRevision)||!validBlockId(expectedVersionId)||!["discardReviewed","confirmedByCaller"].includes(reason))fail("INVALID","Eliminación local no autorizada.");
    return run(data=>{
      const k=keyOf(owner,pageId,sourceSessionId),i=data.entries.findIndex(e=>keyOf(e.scope,e.pageId,e.sessionId)===k);
      if(i<0||data.entries[i].revision!==expectedRevision||data.entries[i].versionId!==expectedVersionId)fail("CONFLICT","El borrador local cambió.");
      data.entries.splice(i,1);
      return data.entries.length?pack(data,true):{next:null,result:true};
    });
  }
  return Object.freeze({save,list,remove,close(){closed=true;}});
}
