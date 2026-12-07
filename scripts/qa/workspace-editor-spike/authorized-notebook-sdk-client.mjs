// This route is served only by the explicitly enabled loopback QA server.
import {signInWithEmailAndPassword,signOut,onIdTokenChanged} from "firebase/auth";
import {openNotebookAuthClient} from "../firebase-emulator/workspace-notebook-auth-client.mjs";
import {createEmulatorNotebookReadSession} from "../../../js/workspace/application/notebook-projection.js";
import {mountAuthorizedNotebook} from "./authorized-notebook-surface.mjs";
const root=document.getElementById("spike"),status=document.getElementById("consult");
const cfg=document.documentElement.dataset;
const scope={scopeKind:"project",projectId:"qa-project"};
const label=(text,type)=>{const node=document.createElement("label"),input=document.createElement("input");node.textContent=text+" ";input.type=type;input.autocomplete="off";node.append(input);return {node,input};};
const email=label("Correo ficticio de QA","email"),password=label("Contraseña ficticia de QA","password");
const login=document.createElement("button");login.type="button";login.textContent="Iniciar sesión de emulador";login.disabled=true;
const panel=document.createElement("section");panel.setAttribute("aria-label","Autenticación de prueba");panel.append(email.node,password.node,login);root.append(panel);
let harness,closed=false,mounted=false;
function clearInputs(){email.input.value="";password.input.value="";}
async function dispose(){if(closed)return;closed=true;clearInputs();try{await harness?.close();}catch{/* local QA cleanup */}}
window.addEventListener("pagehide",()=>{void dispose();},{once:true});
try{
 if(location.hostname!=="127.0.0.1"||cfg.qaProject!=="demo-workspace-validation")throw Error("Invalid QA route");
 harness=await openNotebookAuthClient(cfg.qaProject,{authAddress:cfg.qaAuth,firestoreAddress:cfg.qaFirestore});
 if(closed)await harness.close();else{login.disabled=false;status.textContent="Ingrese una cuenta ficticia del emulador.";}
}catch{status.textContent="Emuladores no disponibles.";}
login.addEventListener("click",async()=>{
 if(closed||mounted||login.disabled||!harness)return;
 const address=email.input.value.trim(),secret=password.input.value;
 clearInputs();
 if(!/^[a-z0-9._+-]{1,100}@example\.invalid$/i.test(address)||!secret||secret.length>256){status.textContent="Solo cuentas ficticias de QA.";return;}
 login.disabled=true;
 let driver,session;
 try{
  const result=await signInWithEmailAndPassword(harness.auth,address,secret);
  // Wait for the auth observer before obtaining a generation-bound lease.
  await new Promise((resolve,reject)=>{let stop;const timeout=setTimeout(()=>{stop?.();reject(Error("Auth observer timeout"));},5000);
   stop=onIdTokenChanged(harness.auth,user=>{if(user?.uid===result.user.uid){clearTimeout(timeout);stop?.();resolve();}},()=>{clearTimeout(timeout);stop?.();reject(Error("Auth observer failed"));});
  });
  if(closed)return;
  driver=await harness.connect();
  if(closed){driver.revoke();return;}
  const uid=driver.readContext().uid;
  session=createEmulatorNotebookReadSession({uid,scope,driver});
  mountAuthorizedNotebook({session,uid,scope,labelText:"Firebase Auth y Firestore Emulator · cuentas y registros ficticios.",readStatus:"Lectura de emulador confirmada. Solo consulta.",endSession:()=>signOut(harness.auth),onDispose:()=>{driver.revoke();void dispose();}});
  mounted=true;panel.remove();
 }catch{
  session?.destroy();driver?.revoke();try{await signOut(harness.auth);}catch{/* no private surface mounted */}
  if(!closed){status.textContent="Sesión verificada no disponible.";login.disabled=false;}
 }
});
