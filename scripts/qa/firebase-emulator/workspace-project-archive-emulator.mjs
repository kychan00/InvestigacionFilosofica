// Coherent, confirmed-only private archive capture in a dedicated demo emulator.
import {Firestore,Timestamp} from "firebase-admin/firestore";
import {capturePersistedProjectArchive,ARCHIVE_COLLECTION_LIMITS} from "../../../js/workspace/application/durable-project-archive.js";
import {ACADEMIC_COLLECTIONS,ACADEMIC_MAX_DOCUMENTS} from "../../../js/workspace/application/academic-persistence.js";
import {ORGANIZATION_COLLECTIONS,ORGANIZATION_MAX_DOCUMENTS} from "../../../js/workspace/application/organization-persistence.js";
import {assignedBibliographyIds} from "../../../js/workspace/application/reading-bibliography-core.js";
import {workspaceDocumentPath} from "../../../js/workspace/application/firestore-record-codec.js";
import {accountFencePath} from "../../../js/workspace/application/workspace-account-fence.js";
import {workspaceLifecyclePath} from "../../../js/workspace/application/workspace-lifecycle-plan.js";
import {repositoryFail as fail} from "../../../js/workspace/application/workspace-repository-contract.js";
const uid="alice",actor=Object.freeze({uid,emailVerified:true}),credential="verified-alice-fixture";
const timeDto=t=>t instanceof Timestamp?{seconds:t.seconds,nanoseconds:t.nanoseconds}:null;
const timestamps=d=>{const r={...d};for(const k of ["createdAt","updatedAt"])if(Object.hasOwn(r,k))r[k]=timeDto(r[k]);return r;};
const workDto=d=>{const raw=d.wsReading;return raw&&typeof raw==="object"&&!Array.isArray(raw)?{...d,wsReading:{...raw,updatedAt:timeDto(raw.updatedAt)}}:d;};
export function createProjectArchiveEmulator(projectId){
 const host=process.env.FIRESTORE_EMULATOR_HOST||"";
 if(!/^demo-workspace-archive-[a-z0-9-]+$/.test(projectId)||!/^(127\.0\.0\.1|localhost):\d+$/.test(host))throw Error("Only dedicated loopback archive fixture allowed");
 const db=new Firestore({projectId,host,ssl:false});let closed=false;
 const ref=p=>db.doc(p.join("/")),value=s=>s.exists?s.data():null;
 function guard(token){if(closed)fail("SESSION_ENDED","Puerto de respaldo cerrado.");if(token!==credential)fail("UNAUTHENTICATED","Credencial de fixture no autorizada.");}
 async function capture(request,token){
  guard(token);
  if(!request||Object.keys(request).length!==2||!Object.hasOwn(request,"scope")||!Object.hasOwn(request,"expectedActivationId")||request.scope?.scopeKind!=="project")fail("INVALID","Solicitud de respaldo incompatible.");
  const cmd=structuredClone(request),root=workspaceDocumentPath(uid,cmd.scope,"wsPages",cmd.expectedActivationId).slice(0,-2);
  const result=await db.runTransaction(async tx=>{
   guard(token);
   const accountFence=value(await tx.get(ref(accountFencePath(uid)))),scopeFence=value(await tx.get(ref(workspaceLifecyclePath(uid,cmd.scope))));
   if(accountFence!==null||scopeFence!==null)fail("NOT_FOUND","Ámbito bloqueado.");
   const account=value(await tx.get(ref(["users",uid]))),rootData=value(await tx.get(ref(root)));
   if(account===null||rootData===null)fail("NOT_FOUND","Proyecto no disponible.");
   if(rootData.workspaceActivationId!==cmd.expectedActivationId)fail("CONFLICT","Activación cambió.");
   async function rows(path,limit,convert=d=>d){
    const q=await tx.get(db.collection(path.join("/")).limit(limit+1));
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
    const s=await tx.get(ref(["users",uid,"workBibliographies",id]));
    bibliographies.push({id,exists:s.exists,record:s.exists?{...s.data(),id}:null});
   }
   guard(token);
   return capturePersistedProjectArchive({actor,request:cmd,observation:{account,accountFence,scopeFence,root:rootData,complete:true,workspace,protocol,academic,organization,notebook,graph,bibliographies}});
  },{maxAttempts:3});
  guard(token);return result;
 }
 return Object.freeze({capture,async close(){if(!closed){closed=true;await db.terminate();}}});
}
