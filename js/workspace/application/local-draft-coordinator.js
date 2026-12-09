import {validBlockId} from "../domain/block-schema.js";
import {equalRepositoryPayload as equal,repositoryFail as fail} from "./workspace-repository-contract.js";
const defaults={now:()=>Date.now(),set:(fn,ms)=>setTimeout(fn,ms),clear:id=>clearTimeout(id)};
const immutable=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(immutable);Object.freeze(v);}return v;};
// Only the verified acknowledgement already installed by the save controller
// can retire this exact draft; a later edit, undo or unrelated remote value cannot.
function confirmed(controller,entry){
  if(!entry.operation)return false;
  try{
    const current=controller.comparison(entry.blockId),op=entry.operation,base=current.confirmed;
    return current.draft===null&&current.operation===null&&base.id===entry.blockId&&
      base.revision===op.expectedRevision+1&&base.lastOperationId===op.operationId&&
      equal(base.payload,op.payload)&&equal(base.payload,entry.draft);
  }catch{return false;}
}
// One fresh session ID per page controller lifetime; never adopt an old entry.
// No storage or remote writes unless explicitly attached by an opted-in caller.
export function createLocalDraftCoordinator({controller,journal,sessionId,enabled=false,scheduler=defaults,onChange=()=>{}}){
  if(enabled!==true||!validBlockId(sessionId)||!controller||["pendingSnapshot","comparison","subscribe"].some(k=>typeof controller[k]!=="function")||
    !journal||["save","remove"].some(k=>typeof journal[k]!=="function")||!scheduler||["now","set","clear"].some(k=>typeof scheduler[k]!=="function")||typeof onChange!=="function")fail("INVALID","Coordinador local no autorizado o inválido.");
  const initial=controller.pendingSnapshot(),pageId=initial.pageId,scope=initial.scope;
  let desired=immutable(JSON.parse(JSON.stringify(initial))),persisted=null,receipt=null,task=null,timer=null,first=null,error=null,closed=false,closing=false,revoking=false,retained=0;
  const status=()=>Object.freeze({state:closed?"closed":revoking?"revoking":error?"error":task||timer!==null||!settled()?"pending":desired.blocks.length?"protected":"empty",
    pendingBlocks:desired.blocks.length,retainedBlocks:retained,hasLocalCopy:!!receipt});
  function notify(){try{onChange(status());}catch{/* rendering cannot change local storage outcome */}}
  function settled(){return desired.blocks.length?!!receipt&&equal(desired,persisted):!receipt;}
  function clearTimer(){if(timer!==null){scheduler.clear(timer);timer=null;}first=null;}
  function schedule(urgent=false){
    if(closed||revoking||error||task)return;
    if(settled()){clearTimer();notify();return;}
    const now=scheduler.now();first??=now;
    if(timer!==null)scheduler.clear(timer);
    const delay=urgent?0:Math.max(0,Math.min(150,first+1000-now));
    timer=scheduler.set(()=>{timer=null;first=null;void flush();},delay);
    notify();
  }
  function capture(){
    if(closed)return false;
    try{
      const current=controller.pendingSnapshot();
      if(current.pageId!==pageId||!equal(current.scope,scope))fail("INVALID","La página del registro cambió.");
      const blocks=new Map(current.blocks.map(b=>[b.blockId,b]));retained=0;
      // Do not drop an unconfirmed draft just because an undo or conflict
      // choice made the controller clean. It remains reviewable on disk.
      for(const previous of desired.blocks)if(!blocks.has(previous.blockId)&&!confirmed(controller,previous)){
        blocks.set(previous.blockId,previous);retained++;
      }
      const next=immutable(JSON.parse(JSON.stringify({...current,blocks:[...blocks.values()]})));
      const urgent=next.blocks.some(b=>b.operation&&!desired.blocks.some(p=>p.blockId===b.blockId&&p.operation?.operationId===b.operation.operationId))||!next.blocks.length;
      if(!equal(next,desired))desired=next;
      schedule(urgent);return true;
    }catch{error="CAPTURE";clearTimer();notify();return false;}
  }
  async function drain(){
    while(!closed&&!revoking&&!error&&!settled()){
      const snapshot=desired,old=receipt;
      try{
        if(snapshot.blocks.length){
          const ack=await journal.save(snapshot,{expectedRevision:old?.revision??0,expectedVersionId:old?.versionId??null});
          if(!ack||ack.pageId!==pageId||ack.sessionId!==sessionId||ack.revision!==(old?.revision??0)+1||!validBlockId(ack.versionId)||ack.versionId===old?.versionId)fail("ACK_UNKNOWN","Confirmación local no verificable.");
          receipt=ack;persisted=snapshot;
        }else{
          if(!old)break;
          if(await journal.remove({pageId,sourceSessionId:sessionId,expectedRevision:old.revision,expectedVersionId:old.versionId,reason:"confirmedByCaller"})!==true)fail("ACK_UNKNOWN","Eliminación local no verificable.");
          receipt=null;persisted=null;
        }
      }catch(e){error=e?.code==="CONFLICT"?"CONFLICT":e?.code==="LIMIT"?"LIMIT":"STORAGE";}
      notify();
    }
    return !closed&&!revoking&&!error&&settled();
  }
  // Recheck after finalization and synchronous notifications: a newer
  // capture may have scheduled another transaction since drain returned.
  function confirmedDrain(flight){return flight.then(ok=>ok&&!closed&&!revoking&&!error&&!task&&settled());}
  function flush(){
    if(closed||revoking||error)return Promise.resolve(false);
    clearTimer();
    if(task)return confirmedDrain(task);
    // Deferral ensures task is installed before a synchronous port can fail.
    task=Promise.resolve().then(drain).finally(()=>{task=null;if(!error&&!settled())schedule(true);notify();});
    const flight=task;notify();return confirmedDrain(flight);
  }
  function retry(){
    if(closed||revoking||closing||task||!error||error==="CONFLICT")return Promise.resolve(false);
    error=null;if(!capture())return Promise.resolve(false);
    return flush();
  }
  const unsubscribe=controller.subscribe(capture);
  capture();
  // Call before closing the page controller. Closing never discards evidence.
  // If an edit arrives during drain, continue until that exact state is stored.
  async function close(){
    if(closed)return true;
    if(closing||revoking)return false;
    closing=true;
    try{
      if(!capture()||!await flush()||!settled()||error)return false;
      unsubscribe();clearTimer();closed=true;notify();return true;
    }finally{closing=false;}
  }
  // After a caller-confirmed policy change, no new local transaction may
  // start. A settled writer can detach without touching the revoked epoch.
  function canDetach(){return closed||!task&&!closing&&!revoking&&!error&&settled();}
  function detachSettled(){
    if(closed)return true;
    if(!canDetach())return false;
    unsubscribe();clearTimer();closed=true;notify();return true;
  }
  // Revocation or storage failure may leave evidence only in memory.
  // Export is not a claim that a file was saved.
  function recoverySnapshot(){return immutable(JSON.parse(JSON.stringify(desired)));}
  // Host calls only after verifying that the persisted lease was revoked.
  // Stop scheduling immediately, wait for any in-flight transaction, then
  // capture the latest controller state without any further journal writes.
  // Even a previously protected draft may have been purged by another tab.
  async function suspendRevoked(){
    if(closing||revoking)fail("CONFLICT","Cierre local en curso.");
    if(closed)return recoverySnapshot();
    revoking=true;clearTimer();notify();
    if(task)await task;
    capture();
    unsubscribe();clearTimer();closed=true;revoking=false;notify();
    return recoverySnapshot();
  }
  return Object.freeze({status,flush,retry,close,canDetach,detachSettled,recoverySnapshot,suspendRevoked});
}
