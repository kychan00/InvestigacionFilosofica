// Isolated privileged emulator. Not a production service.
import {Firestore,FieldValue,Timestamp} from "firebase-admin/firestore";
import {ORGANIZATION_COLLECTIONS,ORGANIZATION_MAX_DOCUMENTS,organizationPath,readPersistedOrganization,planPersistedOrganizationMutation} from "../../../js/workspace/application/organization-persistence.js";
import {accountFencePath} from "../../../js/workspace/application/workspace-account-fence.js";
import {workspaceLifecyclePath} from "../../../js/workspace/application/workspace-lifecycle-plan.js";
import {repositoryFail as fail} from "../../../js/workspace/application/workspace-repository-contract.js";
const uid="alice",actor=Object.freeze({uid,emailVerified:true}),credential="verified-alice-fixture";
const exact=(o,k)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const dto=d=>{const out={...d};for(const k of ["updatedAt","createdAt"])if(Object.hasOwn(out,k)){const t=out[k];out[k]=t instanceof Timestamp?{seconds:t.seconds,nanoseconds:t.nanoseconds}:null;}return out;};
export function createOrganizationPersistenceEmulator(projectId,{afterCommit=null}={}){
 const host=process.env.FIRESTORE_EMULATOR_HOST||"";
 if(!/^demo-workspace-organization-[a-z0-9-]+$/.test(projectId)||!/^(127\.0\.0\.1|localhost):\d+$/.test(host))throw Error("Only dedicated loopback organization fixture allowed");
 if(afterCommit!==null&&typeof afterCommit!=="function")throw Error("Invalid fixture hook");
 const db=new Firestore({projectId,host,ssl:false});let closed=false;
 const ref=p=>db.doc(p.join("/")),value=s=>s.exists?s.data():null;
 function guard(token){if(closed)fail("SESSION_ENDED","Puerto de organización cerrado.");if(token!==credential)fail("UNAUTHENTICATED","Credencial de fixture no autorizada.");}
 async function execute(kind,request,token){
  guard(token);if(!exact(request,kind==="read"?["scope","expectedActivationId"]:["scope","expectedActivationId","operationId","command"]))fail("INVALID","Solicitud de organización incompatible.");
  const cmd=structuredClone(request),root=organizationPath(uid,cmd.scope,"wsOrganization",cmd.expectedActivationId).slice(0,-2);let staged=false;
  try{
   const result=await db.runTransaction(async tx=>{
    guard(token);
    const accountFence=value(await tx.get(ref(accountFencePath(uid)))),scopeFence=value(await tx.get(ref(workspaceLifecyclePath(uid,cmd.scope))));
    if(accountFence!==null||scopeFence!==null)fail("NOT_FOUND","Ámbito bloqueado.");
    const account=value(await tx.get(ref(["users",uid]))),rootData=value(await tx.get(ref(root))),records=[];
    for(const collection of ORGANIZATION_COLLECTIONS){
     const rows=await tx.get(db.collection([...root,collection].join("/")).limit(ORGANIZATION_MAX_DOCUMENTS-records.length+1));
     if(records.length+rows.size>ORGANIZATION_MAX_DOCUMENTS)fail("LIMIT","Inventario de organización fuera de límite.");
     records.push(...rows.docs.map(d=>({collection,id:d.id,data:dto(d.data())})));
    }
    const observation={account,accountFence,scopeFence,root:rootData,records,complete:true};
    if(kind==="read")return readPersistedOrganization({actor,request:cmd,observation});
    const plan=planPersistedOrganizationMutation({actor,request:cmd,observation});
    if(plan.authorized!==false||plan.protocol!=="organization-mutation-v1"||plan.writes.length>4)fail("INVALID","Plan de organización incompatible.");
    guard(token);
    for(const w of plan.writes){
     const collection=w.path.at(-2),id=w.path.at(-1);
     if(JSON.stringify(w.path)!==JSON.stringify(organizationPath(uid,cmd.scope,collection,id)))fail("INVALID","Ruta de organización incompatible.");
     const fields={...w.fields};for(const k of w.serverTimestampFields)fields[k]=FieldValue.serverTimestamp();
     staged=true;
     if(w.method==="create")tx.create(ref(w.path),fields);
     else if(w.method==="update"&&(collection==="wsTasks"||collection==="wsOrganization"&&id==="head"))tx.update(ref(w.path),fields);
     else fail("INVALID","Escritura de organización incompatible.");
    }
    const {writes,authorized,protocol,...summary}=plan;return Object.freeze({...summary,writeCount:writes.length});
   },{maxAttempts:3});
   if(kind==="mutate"&&result.writeCount&&afterCommit)await afterCommit(result);
   guard(token);return result;
  }catch(error){if(staged)fail("ACK_UNKNOWN","Edición posiblemente confirmada; concilie la misma operación.");throw error;}
 }
 return Object.freeze({read:(r,t)=>execute("read",r,t),mutate:(r,t)=>execute("mutate",r,t),async close(){if(!closed){closed=true;await db.terminate();}}});
}
