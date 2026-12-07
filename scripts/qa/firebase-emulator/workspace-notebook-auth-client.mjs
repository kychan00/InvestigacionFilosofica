// QA only: actual Firebase client Auth sessions against the loopback Auth emulator.
// Emulator tokens are unsigned; this is not a production revocation guarantee.
import {initializeApp,deleteApp} from "firebase/app";
import {initializeAuth,inMemoryPersistence,connectAuthEmulator,onIdTokenChanged,getIdTokenResult,signOut} from "firebase/auth";
import {initializeFirestore,memoryLocalCache,connectFirestoreEmulator,terminate} from "firebase/firestore";
import {createNotebookSdkReadBundle} from "./workspace-notebook-sdk-reader.mjs";
import {repositoryFail as fail} from "../../../js/workspace/application/workspace-repository-contract.js";

export function notebookLoopbackAddress(value){
 const m=/^(127\.0\.0\.1|localhost):(\d+)$/.exec(value||"");
 if(!m||+m[2]<1||+m[2]>65535)throw new Error("Only loopback emulators allowed");
 return {host:m[1],port:+m[2]};
}
export async function openNotebookAuthClient(projectId,{authAddress,firestoreAddress,now=Date.now,allocateId=()=>globalThis.crypto.randomUUID()}={}){
 if(!/^demo-workspace-[a-z0-9-]+$/.test(projectId))throw new Error("Only demo projects allowed");
 const a=notebookLoopbackAddress(authAddress),f=notebookLoopbackAddress(firestoreAddress);
 const app=initializeApp({projectId,apiKey:"demo-workspace-auth-key",authDomain:projectId+".firebaseapp.com"},"notebook-"+allocateId());
 const auth=initializeAuth(app,{persistence:inMemoryPersistence});
 connectAuthEmulator(auth,"http://"+a.host+":"+a.port,{disableWarnings:true});
 const db=initializeFirestore(app,{localCache:memoryLocalCache()});connectFirestoreEmulator(db,f.host,f.port);
 const drivers=new Set();let closed=false,generation=0,observedUser=null,stop;
 function changed(user){
  generation++;observedUser=user;
  for(const driver of [...drivers])driver.revoke();
 }
 try{
  await new Promise((resolve,reject)=>{
   stop=onIdTokenChanged(auth,user=>{changed(user);resolve();},error=>{changed(null);reject(error);});
  });
 }catch(error){stop?.();await terminate(db);await deleteApp(app);throw error;}
 async function connect(){
  const user=auth.currentUser,epochAtStart=generation;
  if(closed||!user||user!==observedUser)fail("READ_ONLY","Se requiere una sesión autenticada.");
  let token;
  try{token=await getIdTokenResult(user);}catch{fail("READ_ONLY","Token de prueba no disponible.");}
  const expiry=Date.parse(token.expirationTime);
  if(closed||auth.currentUser!==user||observedUser!==user||generation!==epochAtStart||
    user.emailVerified!==true||token.claims.email_verified!==true||
    token.claims.sub!==user.uid||!Number.isFinite(expiry)||expiry<=now())fail("READ_ONLY","Sesión verificada no disponible.");
  let context=Object.freeze({uid:user.uid,emailVerified:true,epoch:allocateId()}),ended=false,timer;
  const listeners=new Set();
  function revoke(){
   if(ended)return;
   ended=true;context=null;clearTimeout(timer);drivers.delete(driver);
   for(const cb of [...listeners]){try{cb();}catch{/* revoke every consumer */}}
   listeners.clear();
  }
  function readContext(){
   if(!ended&&(closed||generation!==epochAtStart||auth.currentUser!==user||
     user.emailVerified!==true||now()>=expiry))revoke();
   return context;
  }
  function check(signal){
   if(signal?.aborted||!readContext())fail("SESSION_ENDED","Sesión de prueba terminada.");
  }
  const readBundle=createNotebookSdkReadBundle({db,uid:user.uid,readContext,check});
  const driver=Object.freeze({environment:"emulator",readContext,readBundle,revoke,
   subscribeOwnerChange(cb){if(!readContext()||typeof cb!=="function")throw new Error("Inactive auth lease");listeners.add(cb);return()=>listeners.delete(cb);}
  });
  drivers.add(driver);
  timer=setTimeout(revoke,Math.max(0,Math.min(expiry-now(),2147483647)));timer.unref?.();
  return driver;
 }
 return Object.freeze({auth,connect,async close(){
  if(closed)return;closed=true;changed(null);stop?.();
  try{await signOut(auth);}finally{try{await terminate(db);}finally{await deleteApp(app);}}
 }});
}
