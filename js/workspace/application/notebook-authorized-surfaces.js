import {validateScope} from "../domain/block-schema.js";
import {equalRepositoryPayload as equal,repositoryFail as fail} from "./workspace-repository-contract.js";

// Read-only bridge for isolated QA. A session-shaped port is not proof of
// authentication; the actual Auth/Firestore drivers and rules remain required.
export function authorizedNotebookIdentity({uid,scope,session}){
 const owner=validateScope(scope),identity=session?.identity;
 if(typeof uid!=="string"||!uid||identity?.uid!==uid||!equal(identity.scope,owner)||
  identity.synthetic!==false||identity.environment!=="emulator"||typeof identity.epoch!=="string"||!identity.epoch||
  typeof session.read!=="function"||typeof session.destroy!=="function"||typeof session.subscribeInvalidation!=="function")
  fail("READ_ONLY","Se requiere una sesión autorizada de emulador.");
 return Object.freeze({uid,scope:Object.freeze({...owner}),synthetic:false,environment:"emulator",epoch:identity.epoch});
}
export function currentAuthorizedNotebookProjection(session,identity){
 const projection=session.current;
 if(!projection||!equal(projection.identity,identity))fail("READ_ONLY","No hay una lectura autorizada vigente.");
 // Even a page-only or historical-only consultation checks lease generation.
 projection.issues();
 return projection;
}
