import {collection,doc,getDocFromServer,getDocsFromServer,limit,query,where,runTransaction,serverTimestamp,Timestamp} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";
import {createSparkWorkspaceSession} from "./spark-workspace-session.js";
import {repositoryFail as fail} from "./workspace-repository-contract.js";

// Only owner-scoped, allowlisted paths. Firebase Rules enforce permission
// independently of this browser adapter. No credential or paid service.
export function createSparkFirestoreSession({db,user,scope,signal,isCurrent}){
 const ownerUid=user.uid,root=scope.scopeKind==="personal"?["users",ownerUid,"workspace","personal"]:["users",ownerUid,"projects",scope.projectId];
 const kinds=new Set(["wsPages","wsBlocks","wsRevisions"]);
 const id=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!/^__.*__$/.test(v)&&!["constructor","prototype"].includes(v);
 const check=()=>{if(signal.aborted||!isCurrent()||user.emailVerified!==true)fail("SESSION_ENDED","Sesión finalizada.");};
 const allowed=(p,kind)=>{check();if(!root.every((x,i)=>p[i]===x)||!(kind==="document"&&(p.length===4||p.length===6&&kinds.has(p[4])&&id(p[5]))||kind==="collection"&&p.length===5&&kinds.has(p[4])))fail("INVALID","Ruta no disponible.");};
 const dto=v=>v instanceof Timestamp?{seconds:v.seconds,nanoseconds:v.nanoseconds}:Array.isArray(v)?v.map(dto):v&&typeof v==="object"?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,dto(x)])):v;
 const checked=s=>{check();if(s.metadata.fromCache||s.metadata.hasPendingWrites)fail("OFFLINE","Lectura no confirmada.");return s;};
 const data=s=>s.exists()?dto(s.data()):null;
 if(!id(ownerUid)||!id(root[3]))fail("INVALID","Identidad no disponible.");
 return createSparkWorkspaceSession({ownerUid,scope,signal,isCurrent,port:{
  async get(p){allowed(p,"document");return data(checked(await getDocFromServer(doc(db,...p))));},
  async list(p,{limit:count,pageId}){allowed(p,"collection");if(!Number.isInteger(count)||count<1||count>501||pageId!==undefined&&(!id(pageId)||p[4]!=="wsBlocks"))fail("LIMIT","Consulta no disponible.");const filters=pageId===undefined?[]:[where("pageId","==",pageId)];const s=checked(await getDocsFromServer(query(collection(db,...p),...filters,limit(count))));return s.docs.map(d=>({id:d.id,data:dto(d.data())}));},
  transaction:callback=>runTransaction(db,async tx=>{
   const read=new Map();
   return callback({
    async get(p){allowed(p,"document");const s=checked(await tx.get(doc(db,...p)));const v=data(s);read.set(p.join("/"),v);return v;},
    async stage(writes){
     check();if(writes.length>3)fail("LIMIT","Operación demasiado amplia.");
     for(const w of writes){allowed(w.path,"document");const key=w.path.join("/");if(!read.has(key)||w.method==="create"&&read.get(key)!==null||w.method==="update"&&read.get(key)===null)fail("CONFLICT","Precondición no confirmada.");const fields=JSON.parse(JSON.stringify(w.fields));for(const k of w.serverTimestampFields)fields[k]=serverTimestamp();const ref=doc(db,...w.path);if(w.method==="create")tx.set(ref,fields);else if(w.method==="update")tx.update(ref,fields);else fail("INVALID","Operación no disponible.");}
    }
   });
  },{maxAttempts:3})
 }});
}
