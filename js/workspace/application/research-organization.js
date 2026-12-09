import {validateScope,validBlockId} from "../domain/block-schema.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

// Local academic organization, not editor todo blocks or recovery journal.
// No clock inference, telemetry, scheduling, reminders, external calendar.
export const TASK_STATES=Object.freeze(["open","inProgress","done","archived"]);
const MAX_TASKS=500,MAX_JOURNAL=1000,MAX_BYTES=4*1024*1024;
const plain=v=>v!==null&&typeof v==="object"&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const exact=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const invalid=()=>fail("INVALID","Registro de organización incompatible.");
const id=v=>validBlockId(v)&&!/^__.*__$/.test(v)&&!["constructor","prototype"].includes(v);
const size=v=>new TextEncoder().encode(JSON.stringify(v)).length;
function text(v,max,optional=false){
 if(optional&&v===null)return null;
 if(typeof v!=="string"||!v.trim())invalid();
 if(new TextEncoder().encode(v).length>max)fail("LIMIT","Texto de organización fuera del límite.");
 return v;
}
function date(v){
 if(v===null)return null;
 if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith("0000"))invalid();
 const time=new Date(v+"T00:00:00Z");if(!Number.isFinite(time.getTime())||time.toISOString().slice(0,10)!==v)invalid();
 return v;
}
function taskData(v){
 if(!exact(v,["title","detail","dueOn","status"])||!TASK_STATES.includes(v.status))invalid();
 return {title:text(v.title,1000),detail:text(v.detail,8192,true),dueOn:date(v.dueOn),status:v.status};
}
export function validateOrganizationArchive(input){
 if(!exact(input,["schemaVersion","revision","tasks","journal"])||input.schemaVersion!==1||!Number.isSafeInteger(input.revision)||input.revision<0||!Array.isArray(input.tasks)||!Array.isArray(input.journal))invalid();
 if(input.tasks.length>MAX_TASKS||input.journal.length>MAX_JOURNAL)fail("LIMIT","Organización local fuera del límite.");
 const tasks=new Map();
 for(const row of input.tasks){
  if(!exact(row,["id","revision","data"])||!id(row.id)||tasks.has(row.id)||!Number.isSafeInteger(row.revision)||row.revision<1)invalid();
  tasks.set(row.id,{id:row.id,revision:row.revision,data:taskData(row.data)});
 }
 const seen=new Map(),changes=new Map();
 const journal=input.journal.map((entry,i)=>{
  if(entry?.sequence!==i+1)invalid();
  if(entry.kind==="reflection"){
   if(!exact(entry,["sequence","kind","body","day"]))invalid();
   return {sequence:entry.sequence,kind:"reflection",body:text(entry.body,8192),day:date(entry.day)};
  }
  if(!exact(entry,["sequence","kind","event","taskId","from","to","taskRevision"])||entry.kind!=="technical"||!tasks.has(entry.taskId)||!TASK_STATES.includes(entry.to)||!Number.isSafeInteger(entry.taskRevision)||entry.taskRevision<1||entry.taskRevision>tasks.get(entry.taskId).revision)invalid();
  const previous=seen.get(entry.taskId);
  if(entry.event==="taskCreated"){
   if(previous||entry.from!==null||entry.to!=="open"||entry.taskRevision!==1)invalid();
  }else if(entry.event==="taskStatusChanged"){
   if(!previous||entry.from!==previous.to||entry.from===entry.to||entry.taskRevision<=previous.taskRevision)invalid();
  }else invalid();
  seen.set(entry.taskId,entry);
  changes.set(entry.taskId,(changes.get(entry.taskId)??0)+1);
  return {...entry};
 });
 for(const row of tasks.values())if(!seen.has(row.id)||seen.get(row.id).to!==row.data.status||changes.get(row.id)>row.revision)invalid();
 // Each reflection or task revision is exactly one organization mutation.
 const total=[...tasks.values()].reduce((sum,r)=>sum+r.revision,0)+journal.filter(e=>e.kind==="reflection").length;
 if(!Number.isSafeInteger(total)||input.revision!==total)invalid();
 const value={schemaVersion:1,revision:input.revision,tasks:[...tasks.values()],journal};
 if(size(value)>MAX_BYTES)fail("LIMIT","Organización supera el presupuesto local.");
 return freeze(value);
}
export function createSyntheticResearchOrganization({uid,scope,restoreState=null}){
 const owner=freeze({...validateScope(scope)});
 if(owner.scopeKind!=="project"||!id(uid))fail("READ_ONLY","Proyecto sintético requerido.");
 const identity=freeze({uid,scope:owner,synthetic:true});
 let current=validateOrganizationArchive(restoreState??{schemaVersion:1,revision:0,tasks:[],journal:[]}),closed=false;
 function guard(){if(closed)fail("SESSION_ENDED","Organización cerrada.");}
 function check(expected){guard();if(expected!==current.revision)fail("CONFLICT","La organización cambió; revise el estado actual.");}
 function get(id){guard();const row=current.tasks.find(r=>r.id===id);if(!row)fail("NOT_FOUND","Tarea no disponible.");return row;}
 function commit(tasks,journal){const next=validateOrganizationArchive({schemaVersion:1,revision:current.revision+1,tasks,journal});current=next;return next;}
 function addReflection({expectedRevision,body,day=null}){
  check(expectedRevision);
  const entry={sequence:current.journal.length+1,kind:"reflection",body:text(body,8192),day:date(day)};
  commit(current.tasks,[...current.journal,entry]);return current.journal.at(-1);
 }
 function createTask({expectedRevision,id:key,title,detail=null,dueOn=null}){
  check(expectedRevision);
  if(!id(key)||current.tasks.some(r=>r.id===key))fail("INVALID","Identidad de tarea no disponible.");
  const row={id:key,revision:1,data:taskData({title,detail,dueOn,status:"open"})};
  const event={sequence:current.journal.length+1,kind:"technical",event:"taskCreated",taskId:key,from:null,to:"open",taskRevision:1};
  commit([...current.tasks,row],[...current.journal,event]);return get(key);
 }
 function reviseTask({expectedRevision,id:key,expectedTaskRevision,data}){
  check(expectedRevision);const prior=get(key);
  if(prior.revision!==expectedTaskRevision)fail("CONFLICT","La tarea cambió.");
  const next=taskData(data);if(equal(next,prior.data))return prior;
  const row={id:key,revision:prior.revision+1,data:next};
  const tasks=current.tasks.map(r=>r.id===key?row:r);
  const journal=next.status===prior.data.status?current.journal:[...current.journal,{sequence:current.journal.length+1,kind:"technical",event:"taskStatusChanged",taskId:key,from:prior.data.status,to:next.status,taskRevision:row.revision}];
  commit(tasks,journal);return get(key);
 }
 return Object.freeze({identity,get,createTask,reviseTask,addReflection,exportState(){guard();return current;},close(){closed=true;current=null;}});
}
