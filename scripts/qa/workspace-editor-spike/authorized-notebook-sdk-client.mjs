// This route is served only by the explicitly enabled loopback QA server.
import {signInWithEmailAndPassword,signOut,onIdTokenChanged,getIdToken} from "firebase/auth";
import {openNotebookAuthClient} from "../firebase-emulator/workspace-notebook-auth-client.mjs";
import {createEmulatorNotebookReadSession} from "../../../js/workspace/application/notebook-projection.js";
import {createNotebookDraftVault,parkNotebookDraft} from "./notebook-draft-vault.mjs";
import {NOTEBOOK_QA_PROJECTS,notebookQaScope,otherNotebookQaScope} from "./notebook-project-scope.mjs";
import {mountAuthorizedNotebook} from "./authorized-notebook-surface.mjs";
import {runNotebookCleanup} from "./notebook-cleanup.mjs";
const root=document.getElementById("spike"),status=document.getElementById("consult");
const cfg=document.documentElement.dataset;
// Explicit QA opt-in; the ordinary notebook route keeps its existing contract.
const includeReadings=new URLSearchParams(location.search).get("readings")==="1";

const label=(text,type)=>{const node=document.createElement("label"),input=document.createElement("input");node.textContent=text+" ";input.type=type;input.autocomplete="off";node.append(input);return {node,input};};
const email=label("Correo ficticio de QA","email"),password=label("Contraseña ficticia de QA","password");
const login=document.createElement("button");login.type="button";login.textContent="Iniciar sesión de emulador";login.disabled=true;
const projectField=document.createElement("label"),projectSelect=document.createElement("select");projectField.textContent="Proyecto de prueba ";projectSelect.setAttribute("aria-label","Proyecto inicial de prueba");
for(const [i,id] of NOTEBOOK_QA_PROJECTS.entries()){const option=document.createElement("option");option.value=id;option.textContent="Proyecto "+(i===0?"A":"B");projectSelect.append(option);}projectField.append(projectSelect);
const panel=document.createElement("section");panel.setAttribute("aria-label","Autenticación de prueba");panel.append(email.node,password.node,projectField,login);root.append(panel);
let harness,closed=false,active=null,switching=false;
const openHarness=()=>openNotebookAuthClient(cfg.qaProject,{authAddress:cfg.qaAuth,firestoreAddress:cfg.qaFirestore});
async function resetAuth(){
 const previous=harness;harness=null;
 if(previous){try{await signOut(previous.auth);if(previous.auth.currentUser)throw Error("Sign-out not confirmed");}finally{await previous.close();}}
 if(closed)return false;
 const next=await openHarness();if(closed){await next.close();return false;}harness=next;return true;
}
const vault=createNotebookDraftVault();
function clearInputs(){email.input.value="";password.input.value="";}
function retireScope(previous){
 if(!previous)return;
 if(active===previous)active=null;
 runNotebookCleanup([()=>previous.session.destroy(),()=>previous.surface.destroy(),()=>previous.driver.revoke()]);
}
async function dispose(){
 if(closed)return;closed=true;login.disabled=true;panel.hidden=true;
 const previous=active,client=harness;active=null;harness=null;
 try{runNotebookCleanup([clearInputs,()=>vault.clear(),()=>retireScope(previous)]);}catch{/* continue closing SDK */}
 try{await client?.close();}catch{/* local QA cleanup */}
}
window.addEventListener("pagehide",()=>{void dispose();},{once:true});
try{
 if(location.hostname!=="127.0.0.1"||cfg.qaProject!=="demo-workspace-validation")throw Error("Invalid QA route");
 harness=await openHarness();
 if(closed)await harness.close();else{login.disabled=false;status.textContent="Ingrese una cuenta ficticia del emulador.";}
}catch{status.textContent="Emuladores no disponibles.";}
login.addEventListener("click",async()=>{
 if(closed||active||switching||login.disabled||!harness)return;
 const address=email.input.value.trim(),secret=password.input.value;
 let scope;try{scope=notebookQaScope(projectSelect.value);}catch{clearInputs();status.textContent="Proyecto de prueba inválido.";return;}
 clearInputs();
 if(!/^[a-z0-9._+-]{1,100}@example\.invalid$/i.test(address)||!secret||secret.length>256){status.textContent="Solo cuentas ficticias de QA.";return;}
 login.disabled=true;
 let driver,session,stage="sign-in";
  try{
   const result=await signInWithEmailAndPassword(harness.auth,address,secret);
  stage="auth-observer";
   // Wait for the auth observer before obtaining a generation-bound lease.
  await new Promise((resolve,reject)=>{let stop;const timeout=setTimeout(()=>{stop?.();reject(Error("Auth observer timeout"));},5000);
   stop=onIdTokenChanged(harness.auth,user=>{if(user?.uid===result.user.uid){clearTimeout(timeout);stop?.();resolve();}},()=>{clearTimeout(timeout);stop?.();reject(Error("Auth observer failed"));});
  });
  if(closed)return;
  stage="verified-lease";
   driver=await harness.connect();
   if(closed){driver.revoke();return;}
  const uid=driver.readContext().uid;
  session=createEmulatorNotebookReadSession({uid,scope,driver,includeReadings,includeReadingBibliography:includeReadings});
  stage="project-read";
   await session.read(); // No recovered draft before confirmed project access.
  if(closed||session.ended||driver.readContext()?.uid!==uid)throw Error("Inactive scope");
  stage="surface-mount";
   mountScope({uid,scope,driver,session});
   if(session.ended||!driver.readContext())void switchAccount(true);
 }catch(error){
   // QA diagnostics: stage and allowlisted code only, never token/document/error message.
   const code=["READ_ONLY","NOT_FOUND","CONFLICT","OFFLINE","LIMIT","INVALID","SESSION_ENDED"].includes(error?.code)?error.code:"UNCLASSIFIED";
   console.warn("Notebook QA login failure",stage,code);
   try{runNotebookCleanup([()=>{if(active&&active.session===session){const previous=active;try{parkNotebookDraft(vault,previous,true);}finally{retireScope(previous);}}},()=>session?.destroy(),()=>driver?.revoke()]);}catch{/* continue closing the failed login */}
   if(closed)return;let signedOut=false;
  try{signedOut=await resetAuth();}catch{/* fail closed */}
  if(!closed){status.textContent=signedOut?"Sesión verificada no disponible.":"No se confirmó el cierre de sesión. El acceso siguiente permanece bloqueado.";login.disabled=!signedOut;}
 }
});

async function switchAccount(forced=false){
 if(closed||switching||!active)return;
 const previous=active,scope=previous.scope;
 if(!forced&&!previous.surface.canLeave())return;
 if(!vault.hasRoom(previous.uid,scope)){if(forced){login.disabled=true;panel.hidden=true;try{retireScope(previous);}catch{/* remain closed */}const client=harness;harness=null;try{await client?.close();}catch{/* remain closed */}if(!closed)status.textContent="Autorización terminada. Recuperación bloqueada por límite de memoria.";}else status.textContent="Límite de borradores en memoria. No se descartó contenido.";return;}
 switching=true;login.disabled=true;
 // Keep only the canonical local model; no old picker, article or editor DOM.
 try{
  parkNotebookDraft(vault,previous,forced);
  retireScope(previous);
  if(!await resetAuth())return;
  if(!closed){panel.hidden=false;login.disabled=false;status.textContent=forced?"Autorización terminada. Borrador aislado; vuelva a autenticar su cuenta.":"Sesión cerrada. El borrador permanece aislado en memoria.";email.input.focus();}
 }catch{
  if(!closed){panel.hidden=true;login.disabled=true;try{retireScope(previous);}catch{/* stay closed */}const client=harness;harness=null;try{await client?.close();}catch{/* stay closed */}if(!closed)status.textContent="No se confirmó el cierre de sesión. El acceso siguiente permanece bloqueado.";}
 }finally{switching=false;}
}

function mountScope({uid,scope,driver,session}){
 if(closed||driver.readContext()?.uid!==uid||session.ended||!session.current)throw Error("Inactive scope");
 if(!vault.hasRoom(uid,scope))throw Error("Draft capacity reached");
 const saved=vault.takeEntry(uid,scope),existingModel=saved?.model??null;
 let surface;
 try{
  surface=mountAuthorizedNotebook({session,uid,scope,includeReadings,existingModel,projectLabel:scope.projectId==="qa-project"?"Proyecto de prueba A":"Proyecto de prueba B",labelText:"Firebase Auth y Firestore Emulator · cuentas y registros ficticios · borradores por pestaña.",readStatus:"Lectura de emulador confirmada. Solo consulta.",initialRecovery:saved?.recovery??null,observeNetwork:true,onSwitchAccount:()=>void switchAccount(),onSwitchProject:()=>void switchProject(),onRevoked:()=>void switchAccount(true),refreshToken:async()=>{if(active?.driver!==driver||!driver.readContext())return;const user=harness?.auth.currentUser;try{if(user)await getIdToken(user,true);}catch{driver.revoke();}},onDispose:()=>driver.revoke()});
 }catch(error){if(existingModel)vault.put(uid,scope,existingModel,saved?.recovery);throw error;}
 active={uid,scope,driver,session,surface};panel.hidden=true;
}
async function switchProject(){
 if(closed||switching||!active)return;
 const previous=active,next=otherNotebookQaScope(previous.scope);
 if(!previous.surface.canLeave())return;
 if(!vault.canSwitch(previous.uid,previous.scope,next)){status.textContent="Límite de borradores en memoria. No se descartó contenido.";return;}
 switching=true;login.disabled=true;
 let driver,session;
 try{
  // Retire old scope before any asynchronous SDK action. No overlapping editor.
  parkNotebookDraft(vault,previous);
  retireScope(previous);
  status.textContent="Comprobando el nuevo proyecto…";
  driver=await harness.connect();
  if(closed||driver.readContext()?.uid!==previous.uid)throw Error("Owner changed");
  session=createEmulatorNotebookReadSession({uid:previous.uid,scope:next,driver,includeReadings,includeReadingBibliography:includeReadings});
  await session.read(); // Confirm project access before restoring the target draft.
  if(closed||driver.readContext()?.uid!==previous.uid||session.ended)throw Error("Owner changed");
  mountScope({uid:previous.uid,scope:next,driver,session});
 }catch{
  try{runNotebookCleanup([()=>{if(active&&active.session===session){const mounted=active;try{parkNotebookDraft(vault,mounted,true);}finally{retireScope(mounted);}}},()=>session?.destroy(),()=>driver?.revoke(),()=>retireScope(previous)]);}catch{/* do not leave a surface active */}
  if(closed)return;let signedOut=false;
  try{signedOut=await resetAuth();}catch{/* fail closed */}
  if(!closed){panel.hidden=!signedOut;login.disabled=!signedOut;status.textContent=signedOut?"Proyecto no disponible. Borrador anterior aislado; vuelva a iniciar sesión.":"No se confirmó el cierre de sesión. El acceso siguiente permanece bloqueado.";}
 }finally{switching=false;if(!closed&&active&&(active.session.ended||!active.driver.readContext()))void switchAccount(true);}
}
