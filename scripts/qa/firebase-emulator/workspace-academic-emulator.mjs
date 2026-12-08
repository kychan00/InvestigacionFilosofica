// Isolated privileged emulator, no production endpoint or UI authority.
import {Firestore,FieldValue,Timestamp} from "firebase-admin/firestore";
import {ACADEMIC_COLLECTIONS,ACADEMIC_MAX_DOCUMENTS,academicRecordPath,readPersistedAcademic,readPersistedAtlasBoard,planPersistedAcademicRevision} from "../../../js/workspace/application/academic-persistence.js";
import {accountFencePath} from "../../../js/workspace/application/workspace-account-fence.js";
import {workspaceLifecyclePath} from "../../../js/workspace/application/workspace-lifecycle-plan.js";
import {repositoryFail as fail} from "../../../js/workspace/application/workspace-repository-contract.js";
const uid="alice",actor=Object.freeze({uid,emailVerified:true}),credential="verified-alice-fixture";
const exact=(o,k)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const dto=d=>{const out={...d};for(const k of ["updatedAt","createdAt"])if(Object.hasOwn(out,k)){const t=out[k];out[k]=t instanceof Timestamp?{seconds:t.seconds,nanoseconds:t.nanoseconds}:null;}return out;};
export function createAcademicPersistenceEmulator(projectId,{afterCommit=null}={}){
 const host=process.env.FIRESTORE_EMULATOR_HOST||"";
 if(!/^demo-workspace-academic-[a-z0-9-]+$/.test(projectId)||!/^(127\.0\.0\.1|localhost):\d+$/.test(host))throw Error("Only dedicated loopback academic fixture allowed");
 if(afterCommit!==null&&typeof afterCommit!=="function")throw Error("Invalid fixture hook");
 const db=new Firestore({projectId,host,ssl:false});let closed=false;
 const ref=p=>db.doc(p.join("/")),value=s=>s.exists?s.data():null;
 function guard(token){if(closed)fail("SESSION_ENDED","Puerto académico cerrado.");if(token!==credential)fail("UNAUTHENTICATED","Credencial de fixture no autorizada.");}
 async function execute(kind,request,token){
  guard(token);if(!exact(request,kind!=="revise"?["scope","expectedActivationId"]:["scope","expectedActivationId","kind","id","operationId","expectedRevision","data"]))fail("INVALID","Solicitud académica incompatible.");
  const cmd=structuredClone(request),root=academicRecordPath(uid,cmd.scope,"concept",cmd.expectedActivationId,"head").slice(0,-2);let staged=false;
  try{
   const result=await db.runTransaction(async tx=>{
    guard(token);
    const accountFence=value(await tx.get(ref(accountFencePath(uid)))),scopeFence=value(await tx.get(ref(workspaceLifecyclePath(uid,cmd.scope))));
    if(accountFence!==null||scopeFence!==null)fail("NOT_FOUND","Ámbito bloqueado.");
    const account=value(await tx.get(ref(["users",uid]))),rootData=value(await tx.get(ref(root))),records=[];
    for(const collection of Object.values(ACADEMIC_COLLECTIONS)){
     const rows=await tx.get(db.collection([...root,collection].join("/")).limit(ACADEMIC_MAX_DOCUMENTS-records.length+1));
     if(records.length+rows.size>ACADEMIC_MAX_DOCUMENTS)fail("LIMIT","Inventario académico fuera de límite.");
     records.push(...rows.docs.map(d=>({collection,id:d.id,data:dto(d.data())})));
    }
    // Bounded, complete snapshot of canonical source collections in the
    // same transaction. No writes, shadow copies or client-supplied evidence.
    async function sources(p){
     const rows=await tx.get(db.collection(p.join("/")).limit(201));
     if(rows.size>200)fail("LIMIT","Fuentes fuera del presupuesto del laboratorio.");
     return rows.docs.map(d=>({...d.data(),id:d.id}));
    }
    const notebook={library:await sources(["users",uid,"library"]),works:await sources([...root,"works"]),notes:await sources([...root,"notes"])};
    const observation={account,accountFence,scopeFence,root:rootData,records,complete:true,notebook};
    if(kind==="read")return readPersistedAcademic({actor,request:cmd,observation});
    if(kind==="graph"){
     // Preserve legacy subscription order for the Atlas's 90-note view.
     // Read without orderBy first: missing timestamps must not hide notes.
     const millis=v=>v instanceof Timestamp?v.toMillis():null;
     if(notebook.notes.some(n=>millis(n.updatedAt)===null))fail("INVALID","Nota sin fecha confirmada para orden gráfico.");
     notebook.notes.sort((a,b)=>millis(b.updatedAt)-millis(a.updatedAt)||(a.id<b.id?1:a.id>b.id?-1:0));
     async function graphRows(name,limit){
      const rows=await tx.get(db.collection([...root,name].join("/")).limit(limit+1));
      if(rows.size>limit)fail("LIMIT","Inventario gráfico fuera de límite.");
      return rows.docs.map(d=>({id:d.id,data:d.data()}));
     }
     const graph={complete:true,noteLinks:await graphRows("noteLinks",3000),noteBoards:await graphRows("noteBoards",200)};
     return readPersistedAtlasBoard({actor,request:cmd,observation,graph});
    }
    const plan=planPersistedAcademicRevision({actor,request:cmd,observation});
    if(plan.authorized!==false||plan.protocol!=="academic-revision-v1"||plan.writes.length>2)fail("INVALID","Plan académico incompatible.");
    guard(token);
    for(const w of plan.writes){
     const version=w.fields.recordType==="head"?"head":w.fields.revision;
     if(JSON.stringify(w.path)!==JSON.stringify(academicRecordPath(uid,cmd.scope,cmd.kind,cmd.id,version)))fail("INVALID","Ruta académica incompatible.");
     const fields={...w.fields};for(const k of w.serverTimestampFields)fields[k]=FieldValue.serverTimestamp();
     staged=true;
     if(w.method==="create")tx.create(ref(w.path),fields);
     else if(w.method==="update"&&version==="head")tx.update(ref(w.path),fields);
     else fail("INVALID","Escritura académica incompatible.");
    }
    const {writes,authorized,protocol,...summary}=plan;return Object.freeze({...summary,writeCount:writes.length});
   },{maxAttempts:3});
   if(kind==="revise"&&result.writeCount&&afterCommit)await afterCommit(result);
   guard(token);return result;
  }catch(error){if(staged)fail("ACK_UNKNOWN","Edición posiblemente confirmada; concilie la misma operación.");throw error;}
 }
 return Object.freeze({read:(r,t)=>execute("read",r,t),readGraph:(r,t)=>execute("graph",r,t),revise:(r,t)=>execute("revise",r,t),async close(){if(!closed){closed=true;await db.terminate();}}});
}
