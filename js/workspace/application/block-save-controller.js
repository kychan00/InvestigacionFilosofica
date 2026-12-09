import {validBlockId,validateScope,validatePayload} from "../domain/block-schema.js";
import {validateBlockSave,equalRepositoryPayload,repositoryFail as fail} from "./workspace-repository-contract.js";

const defaults={now:()=>Date.now(),set:(fn,ms)=>setTimeout(fn,ms),clear:handle=>clearTimeout(handle)};
const copyRecord=(block,scope,pageId)=>{
  if(!block||block.pageId!==pageId||!validBlockId(block.id)||!Number.isSafeInteger(block.revision)||block.revision<1)fail("INVALID","Registro confirmado inválido.");
  return Object.freeze({id:block.id,pageId,type:block.type,typeVersion:block.typeVersion,status:block.status,revision:block.revision,
    lastOperationId:block.lastOperationId??null,payload:validatePayload(block.type,block.typeVersion,block.payload,scope)});
};
const classify=error=>error?.code==="CONFLICT"?"conflict":error?.code==="OFFLINE"?"offline":"error";
const cloneOp=op=>op&&Object.freeze({...op});

// One page-bound controller; deliberately independent of Tiptap and Firebase.
// A repository session is exclusively owned by this controller.
export function createBlockSaveController({session,scope,pageId,confirmed,allocateOperationId,scheduler=defaults,debounceMs=1250,maxWaitMs=10000,onChange=()=>{}}){
  if(!session||typeof session.saveBlock!=="function"||typeof session.close!=="function"||!validBlockId(pageId)||!Array.isArray(confirmed)||confirmed.length>500||typeof allocateOperationId!=="function"||typeof onChange!=="function"||
    !Number.isSafeInteger(debounceMs)||debounceMs<1000||debounceMs>1500||!Number.isSafeInteger(maxWaitMs)||maxWaitMs<debounceMs||maxWaitMs>10000||
    !scheduler||["now","set","clear"].some(k=>typeof scheduler[k]!=="function"))fail("INVALID","Configuración de guardado inválida.");
  const owner=Object.freeze({...validateScope(scope)}),entries=new Map();
  for(const block of confirmed){
    const base=copyRecord(block,owner,pageId);
    if(entries.has(base.id))fail("INVALID","Bloque confirmado duplicado.");
    entries.set(base.id,{base,draft:null,sent:null,first:null,last:null,state:"clean",failure:null});
  }
  let timer=null,inFlight=null,closed=false,generation=0,autoEnabled=true;
  const issued=new Set(),observers=new Set();
  const current=()=>{if(closed)fail("SESSION_ENDED","Sesión de guardado finalizada.");};
  const find=id=>{current();const entry=entries.get(id);if(!entry)fail("NOT_FOUND","Bloque fuera de la página activa.");return entry;};
  function clearTimer(){if(timer!==null){scheduler.clear(timer);timer=null;}}
  function pending(e){return e.draft!==null||e.sent!==null;}
  function status(){
    const blocks=[...entries.values()].map(e=>Object.freeze({id:e.base.id,revision:e.base.revision,state:e.state,pending:pending(e),failure:e.failure}));
    return Object.freeze({closed,pending:blocks.filter(b=>b.pending).length,saving:inFlight!==null,blocks:Object.freeze(blocks)});
  }
  // Observers may fail; acknowledgement semantics must not depend on rendering.
  let notifying=false,notificationPending=false;
  function notify(){
    if(closed)return;
    notificationPending=true;if(notifying)return;
    notifying=true;
    try{
      while(notificationPending&&!closed){
        notificationPending=false;
        const next=status();
        for(const observer of [...observers]){
          if(closed||notificationPending)break;
          if(!observers.has(observer))continue;
          try{observer(next);}catch{/* Recovery observer failure must not alter remote acknowledgement. */}
        }
        if(!closed&&!notificationPending){try{onChange(next);}catch{/* UI failure is not a repository failure. */}}
      }
    }finally{notifying=false;notificationPending=false;}
  }
  function subscribe(observer){current();if(typeof observer!=="function")fail("INVALID","Observador inválido.");observers.add(observer);return ()=>observers.delete(observer);}
  function deadline(e){return Math.min(e.last+debounceMs,e.first+maxWaitMs);}
  function schedule(){
    clearTimer();if(closed||inFlight||!autoEnabled)return;
    const dirty=[...entries.values()].filter(e=>e.state==="dirty"&&e.draft!==null&&!e.sent);
    if(!dirty.length)return;
    const at=Math.min(...dirty.map(deadline));
    timer=scheduler.set(()=>{timer=null;if(closed||inFlight||!autoEnabled)return;
      const now=scheduler.now(),next=[...entries.values()].filter(e=>e.state==="dirty"&&e.draft!==null&&!e.sent&&deadline(e)<=now).sort((a,b)=>deadline(a)-deadline(b))[0];
      if(next)void send(next);else schedule();
    },Math.max(0,at-scheduler.now()));
  }
  // Pause scheduling, not the immutable operation already in flight.
  // Deadlines and pending drafts survive the pause; explicit flush remains available.
  function setAutoSaveEnabled(value){
    current();if(typeof value!=="boolean")fail("INVALID","Estado de guardado automático inválido.");
    if(autoEnabled===value)return false;
    autoEnabled=value;schedule();return true;
  }
  function stage(id,payload){
    const e=find(id);
    const validated=validateBlockSave({operationId:"validate",blockId:id,expectedRevision:e.base.revision,payload},e.base,owner);
    if(e.draft!==null&&equalRepositoryPayload(e.draft,validated))return false;
    if(!e.sent&&e.state!=="conflict"&&equalRepositoryPayload(e.base.payload,validated)){
      if(e.draft===null&&e.state==="clean")return false;
      e.draft=null;e.first=e.last=null;e.failure=null;e.state="clean";schedule();notify();return true;
    }
    const now=scheduler.now();
    if(e.first===null)e.first=now;
    e.last=now;e.draft=validated;
    if(!["saving","conflict","offline","error","reviewed"].includes(e.state))e.state="dirty";
    schedule();notify();return true;
  }
  function validateAck(ack,op,e){
    const b=ack?.block;
    if(ack?.status!=="confirmed"||!b||b.id!==op.blockId||b.pageId!==pageId||b.status!=="active"||b.type!==e.base.type||b.typeVersion!==e.base.typeVersion||
      b.revision!==op.expectedRevision+1||b.lastOperationId!==op.operationId)fail("ACK_UNKNOWN","Confirmación no verificable.");
    const checked=copyRecord(b,owner,pageId);
    if(!equalRepositoryPayload(checked.payload,op.payload))fail("ACK_UNKNOWN","Contenido confirmado distinto de la operación.");
    return checked;
  }
  async function send(e){
    if(closed||inFlight||!pending(e))return false;
    if(!e.sent){
      try{
        const id=allocateOperationId();
        if(!validBlockId(id)||issued.has(id)||id===e.base.lastOperationId)fail("INVALID","Identificador de operación no disponible.");
        issued.add(id);e.sent=Object.freeze({operationId:id,blockId:e.base.id,expectedRevision:e.base.revision,payload:e.draft});
      }catch{e.state="error";e.failure="INVALID";schedule();notify();return false;}
    }
    const op=e.sent,epoch=generation,token={id:e.base.id};
    clearTimer();inFlight=token;e.state="saving";e.failure=null;
    // A later edit starts its own debounce window; the sent payload stays immutable.
    e.first=e.last=null;notify();
    try{
      if(closed||epoch!==generation)return false;
      const ack=await session.saveBlock(op);
      if(closed||epoch!==generation)return false;
      e.base=validateAck(ack,op,e);e.sent=null;
      if(e.draft!==null&&equalRepositoryPayload(e.draft,e.base.payload)){
        e.draft=null;e.first=e.last=null;e.state="confirmed";
      }else if(e.draft!==null){
        e.first??=scheduler.now();e.last??=e.first;e.state="dirty";
      }else e.state="confirmed";
      return true;
    }catch(error){
      if(closed||epoch!==generation)return false;
      e.state=classify(error);
      e.failure=["CONFLICT","OFFLINE","ACK_UNKNOWN","READ_ONLY","NOT_FOUND","SESSION_ENDED","INVALID"].includes(error?.code)?error.code:"ACK_UNKNOWN";
      // Never discard a possibly committed operation or automatically loop.
      return false;
    }finally{
      if(!closed&&epoch===generation&&inFlight===token){inFlight=null;schedule();notify();}
    }
  }
  async function flush(id){
    const e=find(id);if(inFlight||e.state!=="dirty")return false;
    return send(e);
  }
  async function flushAll(){
    current();if(inFlight)return false;
    for(const e of entries.values()){
      if(closed)return false;
      if(e.state==="dirty")await send(e);
    }
    return !closed&&status().pending===0;
  }
  async function retry(id){
    const e=find(id);if(inFlight||!["offline","error"].includes(e.state)||!pending(e))return false;
    return send(e);
  }
  function comparison(id){
    const e=find(id);
    return Object.freeze({confirmed:e.base,draft:e.draft,operation:cloneOp(e.sent),state:e.state});
  }
  // The caller must fetch a fresh snapshot and show a comparison before resolving.
  // No auto-merge, no automatic resend on conflict.
  function resolveConflict(id,{remote,choice}){
    const e=find(id);
    if(inFlight||e.state!=="conflict"||!["keepDraft","useRemote"].includes(choice))return false;
    const base=copyRecord(remote,owner,pageId);
    if(base.id!==id||base.status!=="active"||base.type!==e.base.type||base.typeVersion!==e.base.typeVersion||base.revision<=e.base.revision)fail("INVALID","La revisión de comparación no es válida.");
    const draft=choice==="keepDraft"?validateBlockSave({operationId:"validate",blockId:id,expectedRevision:base.revision,payload:e.draft},base,owner):null;
    e.base=base;e.sent=null;e.failure=null;
    e.draft=draft!==null&&!equalRepositoryPayload(draft,base.payload)?draft:null;
    // Explicit flush required after comparison; no accidental background overwrite.
    e.state=e.draft===null?"clean":"reviewed";e.first=e.last=null;
    schedule();notify();return true;
  }
  // Internal coordinator entry point. Never autosend recovered material.
  function stageReviewed(id,{expectedRevision,expectedPayload,payload,excludedOperationId=null}){
    const e=find(id);
    if(inFlight||pending(e))fail("PENDING_DRAFT","Resuelva primero los cambios de edición.");
    if(e.base.revision!==expectedRevision||!equalRepositoryPayload(e.base.payload,expectedPayload))fail("CONFLICT","La base del editor cambió; vuelva a comparar.");
    const validated=validateBlockSave({operationId:"validate",blockId:id,expectedRevision,payload},e.base,owner);
    if(excludedOperationId!==null){if(!validBlockId(excludedOperationId))fail("INVALID","Identidad de recuperación inválida.");issued.add(excludedOperationId);}
    if(equalRepositoryPayload(validated,e.base.payload))return false;
    e.draft=validated;e.sent=null;e.first=e.last=null;e.failure=null;e.state="reviewed";schedule();notify();return true;
  }
  function discardReviewed(id){
    const e=find(id);
    if(inFlight||e.state!=="reviewed"||e.sent)return false;
    e.draft=null;e.first=e.last=null;e.failure=null;e.state="clean";schedule();notify();return true;
  }
  function applyReviewed(id){
    const e=find(id);if(inFlight||e.state!=="reviewed"||e.draft===null)return false;
    e.state="dirty";e.first=e.last=scheduler.now();return flush(id);
  }
  function pendingSnapshot(){
    current();
    return Object.freeze({schemaVersion:1,pageId,scope:owner,blocks:Object.freeze([...entries.values()].filter(pending).map(e=>Object.freeze({blockId:e.base.id,baseRevision:e.base.revision,type:e.base.type,typeVersion:e.base.typeVersion,confirmed:e.base.payload,draft:e.draft,operation:cloneOp(e.sent),state:e.state})))});
  }
  function close({discardPending=false}={}){
    if(closed)return true;
    if((inFlight||status().pending)&&discardPending!==true)return false;
    generation++;closed=true;clearTimer();inFlight=null;entries.clear();issued.clear();observers.clear();
    session.close();return true;
  }
  return Object.freeze({stage,setAutoSaveEnabled,flush,flushAll,retry,comparison,resolveConflict,stageReviewed,discardReviewed,applyReviewed,pendingSnapshot,subscribe,status,close});
}
