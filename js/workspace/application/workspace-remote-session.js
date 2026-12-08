import {validateScope} from "../domain/block-schema.js";
import {repositoryFail as fail} from "./workspace-repository-contract.js";

const methods=Object.freeze({activate:1,readTree:0,readPage:1,listCheckpoints:1,saveBlock:1,mutateTree:1,mutateStructure:1,createCheckpoint:1,restoreCheckpoint:1});
const codes=new Set(["INVALID","UNAUTHENTICATED","NOT_FOUND","NOT_ACTIVATED","READ_ONLY","CONFLICT","LIMIT","OFFLINE","ACK_UNKNOWN","SESSION_ENDED"]);
export function createWorkspaceRemoteSession({endpoint,scope,signal,isCurrent,tokenProvider,request=globalThis.fetch,loopbackQA=false}={}){
 const url=new URL(endpoint);
 if(url.username||url.password||url.search||url.hash||!(url.protocol==="https:"||loopbackQA===true&&url.protocol==="http:"&&url.hostname==="127.0.0.1")||typeof tokenProvider!=="function"||typeof isCurrent!=="function"||typeof request!=="function"||!signal)throw TypeError("Configured Workspace service required");
 const owner=Object.freeze({...validateScope(scope)}),controller=new AbortController();
 let closed=false;
 function close(){if(closed)return;closed=true;controller.abort();signal.removeEventListener("abort",close);}
 if(signal.aborted)close();else signal.addEventListener("abort",close,{once:true});
 const current=()=>{if(closed||signal.aborted||!isCurrent())fail("SESSION_ENDED","Sesión finalizada.");};
 async function call(method,args){
  current();let token;
  try{token=await tokenProvider();}catch{fail("UNAUTHENTICATED","No se pudo verificar la sesión.");}
  current();if(typeof token!=="string"||!token)fail("UNAUTHENTICATED","Sesión no disponible.");
  const body=JSON.stringify({scope:owner,method,args}),read=method.startsWith("read")||method==="listCheckpoints";
  if(new TextEncoder().encode(body).length>256*1024)fail("LIMIT","Solicitud demasiado amplia.");
  let response,payload;const operation=new AbortController(),abort=()=>operation.abort();
  controller.signal.addEventListener("abort",abort,{once:true});
  const timer=setTimeout(abort,30000);
  try{
   response=await request(url.href,{method:"POST",headers:{"content-type":"application/json","authorization":"Bearer "+token},body,signal:operation.signal,credentials:"omit",redirect:"error",cache:"no-store",referrerPolicy:"no-referrer"});
   payload=await response.json();
  }catch{current();fail(read?"OFFLINE":"ACK_UNKNOWN","Operación no confirmada.");}
  finally{clearTimeout(timer);controller.signal.removeEventListener("abort",abort);}
  current();
  if(!response.ok||payload?.ok!==true){
   const code=codes.has(payload?.code)?payload.code:read?"OFFLINE":"ACK_UNKNOWN";
   fail(code,"No se pudo confirmar la operación.");
  }
  if(!Object.hasOwn(payload,"result"))fail(read?"OFFLINE":"ACK_UNKNOWN","Respuesta incompatible.");
  return payload.result;
 }
 return Object.freeze({close,...Object.fromEntries(Object.entries(methods).map(([method,arity])=>[method,(...args)=>{
  if(args.length!==arity)fail("INVALID","Solicitud incompatible.");return call(method,args);
 }]))});
}
