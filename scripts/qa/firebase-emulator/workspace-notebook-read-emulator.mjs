// QA only: real client SDK reads against a loopback Firestore emulator.
// Rules Unit Testing supplies mock auth claims, NOT real Firebase Auth tokens.
// No admin client for reads, no production configuration, no write API.
import {initializeTestEnvironment} from "@firebase/rules-unit-testing";
import {createNotebookSdkReadBundle} from "./workspace-notebook-sdk-reader.mjs";
export {createNotebookSdkReadBundle} from "./workspace-notebook-sdk-reader.mjs";
import {readFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {noteDocumentId} from "../../../js/research-notes-model.js";
import {repositoryFail as fail} from "../../../js/workspace/application/workspace-repository-contract.js";
export async function openNotebookEmulatorHarness(projectId){
 const address=/^(127\.0\.0\.1|localhost):(\d+)$/.exec(process.env.FIRESTORE_EMULATOR_HOST||"");
 if(!/^demo-workspace-[a-z0-9-]+$/.test(projectId)||!address||+address[2]<1||+address[2]>65535)throw new Error("Only loopback demo Firestore allowed");
 const rules=await readFile(new URL("./workspace-candidate.rules",import.meta.url),"utf8");
 const env=await initializeTestEnvironment({projectId,firestore:{host:address[1],port:+address[2],rules}});
 const drivers=new Set();let closed=false;
 function connect({uid,emailVerified}){
  if(closed)throw new Error("Harness closed");
  noteDocumentId(uid);if(typeof emailVerified!=="boolean")throw new TypeError("Fixture verification required");
  // Bound once to this mock identity. No privilege elevation on request.
  const db=env.authenticatedContext(uid,{email_verified:emailVerified}).firestore();
  let context=Object.freeze({uid,emailVerified,epoch:randomUUID()}),ended=false;
  const listeners=new Set();
  function revoke(){
   if(ended)return;
   ended=true;context=null;drivers.delete(driver);
   for(const cb of [...listeners]){try{cb();}catch{/* revoke all consumers */}}
   listeners.clear();
  }
  function check(signal){
   if(ended||signal?.aborted)fail("SESSION_ENDED","Sesión de prueba terminada.");
   if(emailVerified!==true)fail("READ_ONLY","Propietario no verificado.");
  }
  const readBundle=createNotebookSdkReadBundle({db,uid,readContext:()=>context,check});
  const driver=Object.freeze({environment:"emulator",readContext:()=>context,readBundle,
   subscribeOwnerChange(cb){if(ended||typeof cb!=="function")throw new Error("Inactive fixture");listeners.add(cb);return()=>listeners.delete(cb);},revoke});
  drivers.add(driver);return driver;
 }
 return Object.freeze({env,connect,async close(){if(closed)return;closed=true;for(const driver of [...drivers])driver.revoke();await env.cleanup();}});
}

