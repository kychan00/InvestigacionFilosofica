import {validBlockId} from "../domain/block-schema.js";
import {readLocalEditorCandidate} from "./local-editor-candidate.js";
import {equalRepositoryPayload as equal,repositoryFail as fail} from "./workspace-repository-contract.js";
// Each episode has a separate journal session. Only uncommitted episodes
// and the active episode remain in memory. No remote port exists here.
export function createLocalCandidateWriter({scope,pageId,openJournal,allocateId,onChange=()=>{}}){
 if(!validBlockId(pageId)||typeof openJournal!=="function"||typeof allocateId!=="function")fail("INVALID","Writer de candidato inválido.");
 const slots=new Map();let current=null,task=null,error=null,stopped=false,closed=false,hold=false;
 const status=()=>Object.freeze({state:closed?"closed":error?"error":task||[...slots.values()].some(s=>!equal(s.desired,s.persisted))?"pending":slots.size?"protected":"idle"});
 function notify(){try{onChange(status());}catch{}}
 function retire(){if(stopped||hold)return;for(const [key,s] of slots)if(key!==current&&equal(s.desired,s.persisted)){s.journal.close();slots.delete(key);}}
 function finish(){current=null;retire();notify();}
 // Keep settled episodes in memory while a deferred consent check is
 // unresolved. The host must release only on a verified current lease.
 function holdEvidence(value){if(closed||stopped)return;hold=value===true;retire();notify();}
 function offer(key,value){
  if(stopped||closed)return false;
  if(key===null){finish();return true;}
  if(!Number.isSafeInteger(key)||key<1)fail("INVALID","Episodio inválido.");
  if(value===null)return true;
  const desired=readLocalEditorCandidate(value,scope,pageId);
  if(current!==key){current=key;retire();}
  let slot=slots.get(key);
  if(!slot){
   if(slots.size>=16)fail("LIMIT","Demasiados candidatos pendientes; copie la evidencia.");
   const id=allocateId();if(!validBlockId(id))fail("INVALID","Sesión inválida.");
   slot={id,journal:openJournal(id),desired:null,persisted:null,receipt:null};slots.set(key,slot);
  }
  if(!equal(slot.desired,desired))slot.desired=desired;
  void flush();return true;
 }
 async function drain(){
  while(!stopped&&!error){
   const slot=[...slots.values()].find(s=>!equal(s.desired,s.persisted));if(!slot)break;
   const value=slot.desired,old=slot.receipt;
   try{
    const ack=await slot.journal.saveEditorCandidate(value,{expectedRevision:old?.revision??0,expectedVersionId:old?.versionId??null});
    if(ack?.pageId!==pageId||ack.sessionId!==slot.id||ack.revision!==(old?.revision??0)+1||!validBlockId(ack.versionId)||ack.versionId===old?.versionId)fail("ACK_UNKNOWN","Candidato no confirmado.");
    slot.receipt=ack;slot.persisted=value;
   }catch(e){error=e?.code==="CONFLICT"?"CONFLICT":"STORAGE";}
   retire();notify();
  }
  return !stopped&&!error&&[...slots.values()].every(s=>equal(s.desired,s.persisted));
 }
 // A new offer can arrive during promise settlement or notification. Never
 // report the old drain as a confirmation of the newer desired evidence.
 function confirmedDrain(flight){
  return flight.then(ok=>ok&&!stopped&&!closed&&!error&&!task&&[...slots.values()].every(s=>equal(s.desired,s.persisted)));
 }
 function flush(){
  if(stopped||closed||error)return Promise.resolve(false);
  if(task)return confirmedDrain(task);
  task=Promise.resolve().then(drain).finally(()=>{
   task=null;
   // An offer can arrive between drain's last check and promise settlement.
   if(!stopped&&!closed&&!error&&[...slots.values()].some(s=>!equal(s.desired,s.persisted)))void flush();
   notify();
  });const flight=task;notify();return confirmedDrain(flight);
 }
 function retry(){if(stopped||closed||!error||error==="CONFLICT"||task)return Promise.resolve(false);error=null;return flush();}
 function canDetach(){return closed||!task&&!error&&[...slots.values()].every(s=>equal(s.desired,s.persisted));}
 function detachSettled(){
  if(closed)return true;
  if(!canDetach())return false;
  stopped=true;closed=true;for(const s of slots.values())s.journal.close();slots.clear();notify();return true;
 }
 async function close(){if(closed)return true;if(!await flush())return false;return detachSettled();}
 async function suspendRevoked(){
  stopped=true;if(task)await task;
  const evidence=[...slots.values()].map(s=>s.desired).filter(Boolean);
  for(const s of slots.values())s.journal.close();slots.clear();closed=true;notify();return Object.freeze(evidence);
 }
 return Object.freeze({offer,finish,holdEvidence,flush,retry,status,close,canDetach,detachSettled,suspendRevoked});
}
