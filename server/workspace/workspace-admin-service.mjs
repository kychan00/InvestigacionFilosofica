import {createHash} from "node:crypto";
import {createTrustedRequestIdentity} from "../../js/workspace/application/trusted-request-identity.js";
import {createServiceTrustedWorkspaceExecutor} from "../../js/workspace/application/trusted-workspace-executor.js";
import {createServiceFirestoreWorkspaceSession} from "../../js/workspace/application/firestore-workspace-session.js";
import {workspaceDocumentPath} from "../../js/workspace/application/firestore-record-codec.js";
import {repositoryFail as fail,WorkspaceRepositoryError} from "../../js/workspace/application/workspace-repository-contract.js";
import {validateScope} from "../../js/workspace/domain/block-schema.js";
import {planWorkspaceActivation} from "../../js/workspace/application/workspace-activation-plan.js";
import {readAccountFence} from "../../js/workspace/application/workspace-account-fence.js";
import {workspaceLifecyclePath} from "../../js/workspace/application/workspace-lifecycle-plan.js";

const controlPath=["workspaceServiceControl","release"];
const digest=v=>createHash("sha256").update(v).digest("hex");
const exact=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const methods=Object.freeze({activate:1,readTree:0,readPage:1,listCheckpoints:1,saveBlock:1,mutateTree:1,mutateStructure:1,createCheckpoint:1,restoreCheckpoint:1});
const publicCodes=new Set(["NOT_ACTIVATED","INVALID","UNAUTHENTICATED","NOT_FOUND","READ_ONLY","CONFLICT","LIMIT","OFFLINE","ACK_UNKNOWN","SESSION_ENDED"]);
const unavailable=()=>fail("READ_ONLY","Servicio de persistencia no disponible.");
const safeError=e=>{const code=e instanceof WorkspaceRepositoryError&&publicCodes.has(e.code)?e.code:"ACK_UNKNOWN";fail(code,"No se pudo confirmar la operación de investigación.");};

// SDK port bound to a single verified request. Only this module knows
// Admin transaction objects. Configuration is supplied by the host, not HTTP.
export function createWorkspaceAdminService({enabled=false,projectId,releaseId,rulesDigest,verifyIdToken,db,FieldValue,Timestamp,now=Date.now}={}){
 if(enabled!==true)return Object.freeze({dispatch:async()=>unavailable()});
 if(typeof releaseId!=="string"||!/^[a-zA-Z0-9_-]{1,128}$/.test(releaseId)||typeof rulesDigest!=="string"||!/^[a-f0-9]{64}$/.test(rulesDigest)||
    !db||typeof db.runTransaction!=="function"||typeof db.doc!=="function"||typeof db.collection!=="function"||typeof FieldValue?.serverTimestamp!=="function"||typeof Timestamp!=="function")throw TypeError("Explicit Admin service configuration required");
 const identity=createTrustedRequestIdentity({projectId,verifyIdToken,now});
 if(db.projectId!==undefined&&db.projectId!==projectId)throw TypeError("Firestore project mismatch");
 const dto=v=>v instanceof Timestamp?{seconds:v.seconds,nanoseconds:v.nanoseconds}:Array.isArray(v)?v.map(dto):v&&typeof v==="object"?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,dto(x)])):v;
 function boundTransaction(actor,scope,{activation=false}={}){
  const root=workspaceDocumentPath(actor.uid,scope,"wsPages","service").slice(0,-2);
  const stillValid=()=>{if(now()>=actor.expiresAt)fail("UNAUTHENTICATED","Sesión vencida.");};
  return cb=>db.runTransaction(async native=>{
   stillValid();
   const admission=await native.get(db.doc(controlPath.join("/")));
   const c=admission.exists?admission.data():null;
   // The release marker is an operational barrier, NOT proof of deployed
   // rules or IAM. Provision it only after the external release review.
   if(!exact(c,["enabled","releaseId","rulesDigest"])||c.enabled!==true||c.releaseId!==releaseId||c.rulesDigest!==rulesDigest)unavailable();
   const account=await native.get(db.doc("users/"+actor.uid));
   if(!account.exists||account.data().deleting===true||account.data().purging===true)fail("NOT_FOUND","Cuenta no disponible.");
   const active=await native.get(db.doc(root.join("/")));
   if(!activation){
    if(!active.exists||typeof active.data().workspaceActivationId!=="string")fail("NOT_ACTIVATED","Ámbito sin activación confirmada.");
    workspaceDocumentPath(actor.uid,scope,"wsPages",active.data().workspaceActivationId);
   }
   let sealed=false;
   const check=()=>{stillValid();if(sealed)fail("INVALID","Lectura posterior a escritura.");};
   const result=await cb({
    async get(path){check();const s=await native.get(db.doc(path.join("/")));return s.exists?dto(s.data()):null;},
    async list(path,{limit,pageId}){check();if(!Number.isInteger(limit)||limit<1||limit>501)fail("LIMIT","Inventario no acotado.");let q=db.collection(path.join("/"));if(pageId!==undefined)q=q.where("pageId","==",pageId);const s=await native.get(q.limit(limit));return {complete:s.size<limit,records:s.docs.map(d=>({id:d.id,data:dto(d.data())}))};},
    async inspectDescendants(path){
     check();if(!activation||JSON.stringify(path)!==JSON.stringify(root))fail("INVALID","Inventario incompatible.");
     // Metadata is not transactional. Release admission requires exact rules
     // and exclusion of independent privileged writers before activation.
     const collections=await db.doc(path.join("/")).listCollections();
     if(collections.length>16)fail("LIMIT","Inventario demasiado amplio.");
     let total=0;const names=[];
     for(const collection of collections){
      const docs=await collection.listDocuments();total+=docs.length;
      if(total>500)fail("LIMIT","Inventario demasiado amplio.");
      if(docs.length)names.push(collection.id);
      for(const ref of docs){check();if((await ref.listCollections()).length)return {complete:true,nonemptyCollections:names,hasNestedDescendants:true};}
     }
     return {complete:true,nonemptyCollections:names,hasNestedDescendants:false};
    },
    async stageWrites(writes){check();if(!Array.isArray(writes)||writes.length>20)fail("LIMIT","Escrituras fuera del límite.");sealed=true;
     for(const w of writes){const ref=db.doc(w.path.join("/")),fields=JSON.parse(JSON.stringify(w.fields));for(const k of w.serverTimestampFields)fields[k]=FieldValue.serverTimestamp();if(w.method==="create")native.create(ref,fields);else if(w.method==="update")native.update(ref,fields);else fail("INVALID","Operación no permitida.");}
    }
   });
   stillValid();return result;
  },{maxAttempts:3});
 }
 async function dispatch(authorization,body){
  let session;
  try{
   if(typeof body!=="string"||Buffer.byteLength(body,"utf8")>256*1024)fail("INVALID","Solicitud fuera del límite.");
   let request;try{request=JSON.parse(body);}catch{fail("INVALID","Solicitud inválida.");}
   if(!exact(request,["scope","method","args"])||!Object.hasOwn(methods,request.method)||!Array.isArray(request.args)||request.args.length!==methods[request.method])fail("INVALID","Comando no disponible.");
   const actor=await identity.verify(authorization),scope=Object.freeze({...validateScope(request.scope)});
   if(request.method==="activate"){
    const operationId=request.args[0],root=workspaceDocumentPath(actor.uid,scope,"wsPages",operationId).slice(0,-2);
    let staged=false;
    try{
     const result=await boundTransaction(actor,scope,{activation:true})(async tx=>{
      await readAccountFence(tx,actor.uid);
      const account=await tx.get(["users",actor.uid]),data=await tx.get(root),lifecycle=await tx.get(workspaceLifecyclePath(actor.uid,scope));
      const inventory=data?.workspaceActivationId?null:await tx.inspectDescendants(root);
      const plan=planWorkspaceActivation({actor,request:{scope,operationId},observation:{account,root:data,lifecycle,inventory}});
      if(plan.writes.length){staged=true;await tx.stageWrites(plan.writes);}
      return {status:plan.status==="prepared"?"activated":plan.status,treeRevision:plan.treeRevision};
     });
     if(now()>=actor.expiresAt)fail("ACK_UNKNOWN","Sesión vencida durante la activación.");
     return result;
    }catch(error){if(staged)fail("ACK_UNKNOWN","Activación no confirmada.");throw error;}
   }
   const runTransaction=boundTransaction(actor,scope);
   const executor=createServiceTrustedWorkspaceExecutor({serverOnly:true,authorize:async()=>({...actor,allowed:true}),runTransaction,receiptDigest:async v=>digest(v),allocateCheckpointId:({operationId,blockId})=>"h-"+digest(JSON.stringify([operationId,blockId]))});
   session=createServiceFirestoreWorkspaceSession({serverOnly:true,actor,scope,readTransaction:runTransaction,execute:(kind,scope,operation)=>executor.execute({kind,scope,operation},null)});
   const result=await session[request.method](...request.args);
   if(now()>=actor.expiresAt)fail("ACK_UNKNOWN","Sesión vencida durante la operación.");
   return result;
  }catch(e){safeError(e);}finally{session?.close();}
 }
 return Object.freeze({dispatch});
}
