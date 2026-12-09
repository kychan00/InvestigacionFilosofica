// Coherent, confirmed-only private archive capture in a dedicated demo emulator.
import {Firestore,Timestamp} from "firebase-admin/firestore";
import {createHash} from "node:crypto";
import {planDurableProjectMaterialization,equalRestoredArchives,RESTORE_MAX_WRITES} from "../../../js/workspace/application/durable-project-materialization.js";
import {BACKUP_MAX_BYTES} from "../../../js/workspace/application/workspace-backup.js";
import {capturePersistedProjectArchive,ARCHIVE_COLLECTION_LIMITS} from "../../../js/workspace/application/durable-project-archive.js";
import {ACADEMIC_COLLECTIONS,ACADEMIC_MAX_DOCUMENTS} from "../../../js/workspace/application/academic-persistence.js";
import {ORGANIZATION_COLLECTIONS,ORGANIZATION_MAX_DOCUMENTS} from "../../../js/workspace/application/organization-persistence.js";
import {assignedBibliographyIds} from "../../../js/workspace/application/reading-bibliography-core.js";
import {workspaceDocumentPath} from "../../../js/workspace/application/firestore-record-codec.js";
import {accountFencePath} from "../../../js/workspace/application/workspace-account-fence.js";
import {workspaceLifecyclePath} from "../../../js/workspace/application/workspace-lifecycle-plan.js";
import {repositoryFail as fail} from "../../../js/workspace/application/workspace-repository-contract.js";
// Fixed demo identities only; never derive Admin scope from a request payload.
const fixtureCredentials=Object.freeze({alice:"verified-alice-fixture",bob:"verified-bob-fixture"});
const timeDto=t=>t instanceof Timestamp?{seconds:t.seconds,nanoseconds:t.nanoseconds}:null;
const timestamps=d=>{const r={...d};for(const k of ["createdAt","updatedAt"])if(Object.hasOwn(r,k))r[k]=timeDto(r[k]);return r;};
const workDto=d=>{const raw=d.wsReading;return raw&&typeof raw==="object"&&!Array.isArray(raw)?{...d,wsReading:{...raw,updatedAt:timeDto(raw.updatedAt)}}:d;};
const digest=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const exact=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const knownCollections=[...Object.keys(ARCHIVE_COLLECTION_LIMITS),"wsProtocol",...Object.values(ACADEMIC_COLLECTIONS),...ORGANIZATION_COLLECTIONS,"works","notes","noteLinks","noteBoards"];
const activeRestores=new Set();
// Per-call aggregate counters; no paths, identifiers, document contents or
// persistent reporting. This is SDK activity, not a billable-read meter.
function archiveActivity(){
 const counts={transactionAttempts:0,pointReadRequests:0,queryRequests:0,queryDocuments:0,queryReadFloor:0,metadataRequests:0,stagedCreates:0};
 return {
  transaction(tx){
   counts.transactionAttempts++;
   return {
    async point(ref){counts.pointReadRequests++;return tx.get(ref);},
    async getAll(...refs){counts.pointReadRequests+=refs.length;return tx.getAll(...refs);},
    async query(query){counts.queryRequests++;const q=await tx.get(query);counts.queryDocuments+=q.size;counts.queryReadFloor+=Math.max(1,q.size);return q;},
    create(ref,fields){counts.stagedCreates++;return tx.create(ref,fields);}
   };
  },
  async children(ref){counts.metadataRequests++;return ref.listCollections();},
  snapshot(){return Object.freeze({...counts,estimatedDocumentReads:counts.pointReadRequests+counts.queryReadFloor,billingMeasured:false});}
 };
}
function sdkFields(fields){
 const out={...fields},stamp=t=>new Timestamp(t.seconds,t.nanoseconds);
 for(const k of ["createdAt","updatedAt","workspaceActivatedAt"])if(Object.hasOwn(out,k))out[k]=stamp(out[k]);
 if(out.wsReading)out.wsReading={...out.wsReading,updatedAt:stamp(out.wsReading.updatedAt)};
 return out;
}
export function createProjectArchiveEmulator(projectId,{afterRestoreCommit=null,fixtureUid="alice"}={}){
 if(typeof fixtureUid!=="string"||!Object.hasOwn(fixtureCredentials,fixtureUid))throw Error("Unknown archive fixture identity");
 const uid=fixtureUid,actor=Object.freeze({uid,emailVerified:true}),credential=fixtureCredentials[uid];
 const host=process.env.FIRESTORE_EMULATOR_HOST||"";
 if(!/^demo-workspace-archive-[a-z0-9-]+$/.test(projectId)||!/^(127\.0\.0\.1|localhost):\d+$/.test(host))throw Error("Only dedicated loopback archive fixture allowed");
 if(afterRestoreCommit!==null&&typeof afterRestoreCommit!=="function")throw Error("Invalid fixture hook");
 const db=new Firestore({projectId,host,ssl:false});let closed=false,busy=false;
 const ref=p=>db.doc(p.join("/")),value=s=>s.exists?s.data():null;
 function guard(token){if(closed)fail("SESSION_ENDED","Puerto de respaldo cerrado.");if(token!==credential)fail("UNAUTHENTICATED","Credencial de fixture no autorizada.");}
 async function capture(request,token){
  guard(token);
  if(!request||Object.keys(request).length!==2||!Object.hasOwn(request,"scope")||!Object.hasOwn(request,"expectedActivationId")||request.scope?.scopeKind!=="project")fail("INVALID","Solicitud de respaldo incompatible.");
  const cmd=structuredClone(request),root=workspaceDocumentPath(uid,cmd.scope,"wsPages",cmd.expectedActivationId).slice(0,-2);
  const activity=archiveActivity();
  const result=await db.runTransaction(async raw=>{
   const tx=activity.transaction(raw);guard(token);
   const accountFence=value(await tx.point(ref(accountFencePath(uid)))),scopeFence=value(await tx.point(ref(workspaceLifecyclePath(uid,cmd.scope))));
   if(accountFence!==null||scopeFence!==null)fail("NOT_FOUND","Ámbito bloqueado.");
   const account=value(await tx.point(ref(["users",uid]))),rootData=value(await tx.point(ref(root)));
   if(account===null||rootData===null)fail("NOT_FOUND","Proyecto no disponible.");
   if(rootData.workspaceActivationId!==cmd.expectedActivationId)fail("CONFLICT","Activación cambió.");
   async function rows(path,limit,convert=d=>d){
    const q=await tx.query(db.collection(path.join("/")).limit(limit+1));
    if(q.size>limit)fail("LIMIT","Captura fuera del presupuesto del laboratorio.");
    return q.docs.map(d=>({id:d.id,data:convert(d.data())}));
   }
   async function multi(names,limit){
    const result=[];
    for(const collection of names){
     const found=await rows([...root,collection],limit-result.length,timestamps);
     result.push(...found.map(r=>({collection,...r})));
    }
    return result;
   }
   const workspace={};
   for(const [name,limit] of Object.entries(ARCHIVE_COLLECTION_LIMITS))workspace[name]=await rows([...root,name],limit,timestamps);
   const protocol=await rows([...root,"wsProtocol"],51,timestamps);
   const academic=await multi(Object.values(ACADEMIC_COLLECTIONS),ACADEMIC_MAX_DOCUMENTS);
   const organization=await multi(ORGANIZATION_COLLECTIONS,ORGANIZATION_MAX_DOCUMENTS);
   const sources=async(path,convert)=>(await rows(path,200,convert)).map(r=>({...r.data,id:r.id}));
   const notebook={library:await sources(["users",uid,"library"]),works:await sources([...root,"works"],workDto),notes:await sources([...root,"notes"])};
   if(notebook.notes.some(n=>!(n.updatedAt instanceof Timestamp)))fail("INVALID","Nota sin orden de servidor confirmado.");
   notebook.notes.sort((a,b)=>b.updatedAt.seconds-a.updatedAt.seconds||b.updatedAt.nanoseconds-a.updatedAt.nanoseconds||(a.id<b.id?1:a.id>b.id?-1:0));
   const graph={complete:true,noteLinks:await rows([...root,"noteLinks"],3000),noteBoards:await rows([...root,"noteBoards"],200)};
   const bibliographies=[];
   for(const id of assignedBibliographyIds(notebook.works)){
    const s=await tx.point(ref(["users",uid,"workBibliographies",id]));
    bibliographies.push({id,exists:s.exists,record:s.exists?{...s.data(),id}:null});
   }
   guard(token);
   return capturePersistedProjectArchive({actor,request:cmd,observation:{account,accountFence,scopeFence,root:rootData,complete:true,workspace,protocol,academic,organization,notebook,graph,bibliographies}});
  },{maxAttempts:3});
  guard(token);return Object.freeze({...result,activity:activity.snapshot()});
 }
 // Fresh IDs are deterministically bound to destination + exact operation.
 // A repeat after lost acknowledgement must never allocate a second copy.
 // This is a loopback fixture only; metadata enumeration is not a
 // transactional predicate against arbitrary privileged external writers.
 async function restore(request,token){
  guard(token);
  if(!exact(request,["scope","operationId","title","text","confirmed"])||request.confirmed!==true||request.scope?.scopeKind!=="project"||
     typeof request.text!=="string"||request.text.length>BACKUP_MAX_BYTES||Buffer.byteLength(request.text,"utf8")>BACKUP_MAX_BYTES)fail("INVALID","Restauración explícita V2 requerida.");
  const cmd=structuredClone(request),scope=cmd.scope;
  const root=workspaceDocumentPath(uid,scope,"wsPages",cmd.operationId).slice(0,-2);
  const identity=digest([uid,scope.projectId,cmd.operationId]),requestDigest=digest([identity,cmd.title,cmd.text]);
  const activationId="restore-"+identity,allocateId=(kind,id)=>"r-"+digest([identity,kind,id]);
  const now=Timestamp.now(),importedAt=timeDto(now);
  const plan=planDurableProjectMaterialization({text:cmd.text,actor,targetScope:scope,allocateId,activationId,title:cmd.title,importedAt});
  if(plan.authorized!==false||plan.protocol!=="durable-project-materialization-v1"||plan.writes.length>RESTORE_MAX_WRITES)fail("INVALID","Plan de restauración incompatible.");
  const lock=projectId+":"+uid;
  if(activeRestores.has(lock))fail("CONFLICT","Otra restauración está en curso en el laboratorio.");
  activeRestores.add(lock);busy=true;let staged=false,committed=false;
  const activity=archiveActivity();
  try{
   const outcome=await db.runTransaction(async raw=>{
    const tx=activity.transaction(raw);guard(token);
    const [af,sf,account,dest]=await tx.getAll(ref(accountFencePath(uid)),ref(workspaceLifecyclePath(uid,scope)),ref(["users",uid]),ref(root));
    if(af.exists||sf.exists||!account.exists||account.data().deleting===true||account.data().purging===true||account.data().status==="purging")fail("NOT_FOUND","Ámbito bloqueado.");
    if(dest.exists){
     const d=dest.data();
     if(d.workspaceRestoreDigest!==requestDigest||d.workspaceRestoreOperationId!==cmd.operationId||d.workspaceActivationId!==activationId||d.status!=="paused"||d.title!==cmd.title)fail("CONFLICT","Destino ya existente o restauración distinta.");
     return {replayed:true,writeCount:0};
    }
    // Reject orphan descendants, including unknown collections and missing
    // intermediate parents. listCollections is nontransactional; use
    // transactional queries for every known collection as an additional guard.
    if((await activity.children(ref(root))).length)fail("CONFLICT","El destino contiene descendientes previos.");
    for(const name of knownCollections){
     if(!(await tx.query(db.collection([...root,name].join("/")).limit(1))).empty)fail("CONFLICT","El destino contiene documentos previos.");
    }
    const keys=new Map(),reserve=p=>keys.set(p.join("/"),p);
    for(const w of plan.writes){
     const p=w.path,local=p.length===6&&p.slice(0,4).join("/")===root.join("/")&&knownCollections.includes(p[4]);
     const accountRecord=p.length===4&&p[0]==="users"&&p[1]===uid&&["library","workBibliographies"].includes(p[2]);
     const isRoot=p.join("/")===root.join("/");
     if(w.method!=="create"||!(local||accountRecord||isRoot))fail("INVALID","Ruta de restauración incompatible.");
     if(!isRoot)reserve(p);
    }
    // Reserve absent external references too; they must not unexpectedly
    // resolve to unrelated private account records after import.
    for(const m of plan.idMap){
     if(m.kind==="workLibrary")reserve(["users",uid,"library",m.next]);
     if(m.kind==="workProject"||m.kind==="bibliography")reserve(["users",uid,"workBibliographies",m.next]);
    }
    if(keys.size>RESTORE_MAX_WRITES+400)fail("LIMIT","Demasiadas reservas de restauración.");
    const paths=[...keys.values()];
    for(let i=0;i<paths.length;i+=100){
     const refs=paths.slice(i,i+100).map(ref);
     if((await tx.getAll(...refs)).some(s=>s.exists))fail("CONFLICT","Identidad de destino ya ocupada.");
    }
    for(const p of paths.filter(p=>p.length===4)){
     if((await activity.children(ref(p))).length)fail("CONFLICT","Identidad de cuenta con descendientes previos.");
    }
    const addedLibrary=plan.writes.filter(w=>w.path.length===4&&w.path[2]==="library").length;
    const library=await tx.query(db.collection(["users",uid,"library"].join("/")).limit(201));
    if(library.size+addedLibrary>200)fail("LIMIT","Biblioteca fuera del límite de relectura.");
    if((await activity.children(ref(root))).length)fail("CONFLICT","El destino cambió durante la inspección.");
    guard(token);
    for(const w of plan.writes){
     const fields=sdkFields(w.fields);
     if(w.path.join("/")===root.join("/"))Object.assign(fields,{workspaceRestoreDigest:requestDigest,workspaceRestoreOperationId:cmd.operationId});
     staged=true;tx.create(ref(w.path),fields);
    }
    return {replayed:false,writeCount:plan.writes.length};
   },{maxAttempts:1});
   committed=true;
   if(afterRestoreCommit&&outcome.writeCount)await afterRestoreCommit(outcome);
   guard(token);
   const restored=await capture({scope,expectedActivationId:activationId},token);
   if(!equalRestoredArchives(plan.targetArchive,restored.text))fail("CONFLICT","Contenido de destino divergente tras restauración.");
   return Object.freeze({environment:"emulator",status:"confirmed",scope,activationId,...outcome,
    checkpointProvenanceUnavailable:plan.checkpointProvenanceUnavailable,unavailableReferences:plan.unavailableReferences,
    activity:Object.freeze({transaction:activity.snapshot(),readback:restored.activity})});
  }catch(error){
   if(staged||committed)fail("ACK_UNKNOWN","Restauración posiblemente confirmada; concilie exactamente la misma solicitud.");
   throw error;
  }finally{busy=false;activeRestores.delete(lock);}
 }
 // Read only the atomic root marker. This is evidence of a commit,
 // not a comparison of all restored content and not a permission to retry.
 async function inspectRestore(request,token){
  guard(token);
  if(!exact(request,["scope","operationId"])||!exact(request.scope,["scopeKind","projectId"])||request.scope.scopeKind!=="project")fail("INVALID","Consulta de restauración incompatible.");
  const {scope,operationId}=structuredClone(request);
  const root=workspaceDocumentPath(uid,scope,"wsPages",operationId).slice(0,-2);
  const activationId="restore-"+digest([uid,scope.projectId,operationId]);
  const activity=archiveActivity();
  const status=await db.runTransaction(async raw=>{
   const tx=activity.transaction(raw);guard(token);
   const [af,sf,account,dest]=await tx.getAll(ref(accountFencePath(uid)),ref(workspaceLifecyclePath(uid,scope)),ref(["users",uid]),ref(root));
   if(af.exists||sf.exists||!account.exists||account.data().deleting===true||account.data().purging===true||account.data().status==="purging")fail("NOT_FOUND","Ámbito bloqueado.");
   const d=dest.exists?dest.data():null;
   return d?.workspaceVersion===1&&d.workspaceActivationId===activationId&&d.workspaceRestoreOperationId===operationId&&
    typeof d.workspaceRestoreDigest==="string"&&/^[a-f0-9]{64}$/.test(d.workspaceRestoreDigest)?"commitObserved":"unknown";
  },{maxAttempts:1});
  guard(token);return Object.freeze({environment:"emulator",scope,operationId,status,activity:activity.snapshot()});
 }
 // Construct the UI capability only after validating the fixture credential.
 function bindWritingPort(token){
  guard(token);
  return Object.freeze({environment:"emulator",ownerUid:uid,capture:request=>capture(request,token),restore:request=>restore(request,token),inspectRestore:request=>inspectRestore(request,token)});
 }
 return Object.freeze({capture,restore,inspectRestore,bindWritingPort,async close(){if(busy)fail("CONFLICT","Restauración en curso.");if(!closed){closed=true;await db.terminate();}}});
}
