import {openAuthorizedReadingEditIntent} from "./authorized-reading-edit-intent.js";
import {readPersistedReading} from "./reading-persistence-contract.js";
import {equalRepositoryPayload as equal,repositoryFail as fail} from "./workspace-repository-contract.js";

// One in-memory edit per existing read lease. The injected writer is a
// candidate port, not an authority; refresh must publish a new server read
// via the existing read lifecycle. No storage, replay or automatic rebase.
export function createAuthorizedReadingWriteRecovery({session,write,refresh}){
 if(session?.identity?.synthetic!==false||session.identity.environment!=="emulator"||
  session.identity.scope?.scopeKind!=="project"||typeof session.subscribeInvalidation!=="function"||
  typeof session.invalidate!=="function"||typeof write!=="function"||typeof refresh!=="function")
  fail("INVALID","Puerto candidato de edición requerido.");
 let phase="idle",intent=null,pending=null,reviewed=null,reviewProjection=null,stop=null;
 function close(){
  phase="closed";intent?.close();intent=null;pending=null;reviewed=null;reviewProjection=null;
  const release=stop;stop=null;release?.();
 }
 function owner(){
  if(phase==="closed"||session.ended){close();return false;}
  try{void session.current;return phase!=="closed"&&!session.ended;}
  catch{close();return false;}
 }
 function requireOwner(){if(!owner())fail("SESSION_ENDED","Edición cerrada.");}
 function invalidate(reason){
  if(reason==="owner"||reason==="closed"||session.ended){close();return;}
  if(phase==="editing"){intent?.close();intent=null;phase="idle";}
  if(phase==="reviewed"){reviewed=null;reviewProjection=null;phase="awaitingReview";}
 }
 stop=session.subscribeInvalidation(invalidate);
 if(!owner()){close();fail("SESSION_ENDED","Edición cerrada.");}
 function begin(ref){
  requireOwner();if(phase!=="idle")fail("CONFLICT","Resuelva la edición pendiente.");
  const next=openAuthorizedReadingEditIntent({session,ref});
  const base=next.getBase();intent=next;phase="editing";return base;
 }
 async function submit(state){
  requireOwner();if(phase!=="editing"||!intent)fail("CONFLICT","Edición no disponible.");
  const base=intent.getBase(),command=intent.prepare(state);
  const attempt={base,command,outcome:null};
  pending=attempt;intent.close();intent=null;phase="saving";
  // Retire the old projection before dispatch, not after the network settles.
  session.invalidate();
  if(!owner()||pending!==attempt)return "closed";
  let outcome;
  try{
   const ack=await write(command);
   const expected=equal(base.state,command.state)?"unchanged":"updated";
   outcome=ack?.status===expected&&ack.requiresFreshRead===true?expected:"ACK_UNKNOWN";
  }catch(error){
   // Only documented pre-staging errors can be called definite rejection.
   // Generic transport failures and ambiguous acknowledgments remain unknown.
   outcome=["CONFLICT","READ_ONLY","NOT_FOUND","INVALID","LIMIT","UNAUTHENTICATED"].includes(error?.code)?error.code:"ACK_UNKNOWN";
  }
  if(!owner()||pending!==attempt)return "closed";
  attempt.outcome=outcome;phase="awaitingReview";
  // A read started by another consumer during the write is also stale.
  session.invalidate();
  return owner()?outcome:"closed";
 }
 async function review(){
  requireOwner();if(phase!=="awaitingReview"||!pending)fail("CONFLICT","No hay resultado pendiente de consultar.");
  const attempt=pending,prior=session.current;
  phase="reviewing";
  try{
   const refreshed=await refresh();
   if(!owner()||pending!==attempt)return null;
   if(refreshed===false)fail("OFFLINE","Lectura nueva no confirmada.");
   const projection=session.current;
   if(!projection||projection===prior||typeof projection.readingGet!=="function")fail("OFFLINE","Lectura nueva no confirmada.");
   let row;
   try{row=projection.readingGet(attempt.command.ref);}
   catch(error){if(error?.code!=="NOT_FOUND")throw error;row=null;}
   if(!owner()||pending!==attempt)return null;
   if(session.current!==projection)fail("SESSION_ENDED","Lectura desplazada.");
   const sameAssignment=!!row&&equal(row.ref,attempt.command.ref)&&row.activationId===attempt.command.expectedActivationId&&
    row.status==="ready"&&row.record?.assignmentEpoch===attempt.command.expectedEpoch;
   const current=sameAssignment?readPersistedReading(row.record).record:null;
   const matches=!!current&&equal(current.state,attempt.command.state);
   // Same revision but different base, or a revision moving backwards, is
   // not a safe new base (e.g. restore or incompatible observation).
   const minimumRevision=attempt.base.revision+(attempt.outcome==="updated"?1:0);
   const coherent=!!current&&current.revision>=minimumRevision&&
    (current.revision!==attempt.base.revision||equal(current,attempt.base));
   const canEdit=coherent&&row.projectStatus==="active"&&!matches;
   reviewed=Object.freeze({outcome:attempt.outcome,historicalOutcome:["updated","unchanged"].includes(attempt.outcome)?"acknowledged":"notEstablished",
    status:!sameAssignment?"assignmentUnavailable":!coherent?"incompatibleBase":matches?"matchesIntent":"differs",
    base:attempt.base.state,intended:attempt.command.state,current:current?.state??null,
    currentRevision:current?.revision??null,canEdit});
   reviewProjection=projection;phase="reviewed";return reviewed;
  }catch{
   if(!owner()||pending!==attempt)return null;
   reviewed=null;reviewProjection=null;phase="awaitingReview";
   return null;
  }
 }
 function getReview(){
  requireOwner();
  if(phase!=="reviewed"||!reviewed||session.current!==reviewProjection)fail("CONFLICT","Consulte nuevamente el estado actual.");
  return reviewed;
 }
 function reopen(){
  const result=getReview();if(!result.canEdit)fail("READ_ONLY","No se puede trasladar esta edición.");
  const next=openAuthorizedReadingEditIntent({session,ref:pending.command.ref});
  const base=next.getBase();
  const command=next.prepare(base.state);
  if(command.expectedActivationId!==pending.command.expectedActivationId||command.expectedEpoch!==pending.command.expectedEpoch||base.revision!==result.currentRevision||!equal(base.state,result.current)){next.close();fail("CONFLICT","La consulta cambió.");}
  // Only an explicit new submit can choose the state. Do not carry the
  // previous proposed state into the new request automatically.
  pending=null;reviewed=null;reviewProjection=null;intent=next;phase="editing";return base;
 }
 function discard(){
  requireOwner();
  if(phase==="saving"||phase==="reviewing")fail("CONFLICT","Operación en curso.");
  intent?.close();intent=null;pending=null;reviewed=null;reviewProjection=null;phase="idle";
 }
 return Object.freeze({begin,submit,review,getReview,reopen,discard,close,get phase(){return owner()?phase:"closed";}});
}
