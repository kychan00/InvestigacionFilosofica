import {validateReadingWrite,readPersistedReading} from "./reading-persistence-contract.js";
import {validBlockId} from "../domain/block-schema.js";
import {equalRepositoryPayload as equal,repositoryFail as fail} from "./workspace-repository-contract.js";

// Candidate intent preparation only. No write port, network call, storage,
// rebase, or new authority. The existing read session owns the generation.
// A trusted service must independently derive actor/paths and check CAS.
export function openAuthorizedReadingEditIntent({session,ref}){
 const identity=session?.identity;
 if(identity?.synthetic!==false||identity.environment!=="emulator"||identity.scope?.scopeKind!=="project")fail("READ_ONLY","Sesión autorizada requerida.");
 const projection=session.current;
 if(session.ended||!projection||typeof projection.readingGet!=="function")fail("READ_ONLY","Lectura confirmada requerida.");
 function guard(){
  if(session.ended||session.current!==projection)fail("SESSION_ENDED","La consulta dejó de estar vigente; revise el seguimiento de nuevo.");
 }
 guard();
 const row=projection.readingGet(ref);
 guard();
 if(!row||!equal(row.ref,ref)||row.projectStatus!=="active"||row.status!=="ready"||!validBlockId(row.activationId)||/^__.*__$/.test(row.activationId)||["constructor","prototype"].includes(row.activationId))fail("READ_ONLY","Seguimiento confirmado y activo requerido.");
 const {record}=readPersistedReading(row.record);
 if(!record)fail("READ_ONLY","Inscriba la lectura antes de editar.");
 // Canonical identity and revision are captured at form open, not looked up
 // from a later generation at submit time.
 const op=validateReadingWrite({ref:row.ref,expectedEpoch:record.assignmentEpoch,expectedRevision:record.revision,state:record.state},identity.scope);
 const scope=Object.freeze({...identity.scope}),activationId=row.activationId;
 let closed=false;
 function live(){if(closed)fail("SESSION_ENDED","Edición cerrada.");guard();}
 return Object.freeze({
  getBase(){live();return record;},
  prepare(state){
   live();
   const next=validateReadingWrite({...op,state},scope);
   live();
   return Object.freeze({scope,ref:Object.freeze({...next.ref}),expectedActivationId:activationId,expectedEpoch:next.expectedEpoch,expectedRevision:next.expectedRevision,state:next.state});
  },
  close(){closed=true;}
 });
}
