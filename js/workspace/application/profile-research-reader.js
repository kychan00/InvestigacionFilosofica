import {noteDocumentId,noteScope,NOTE_SCHEMA_VERSION,NOTE_TYPES,LOCATOR_TYPES} from "../../research-notes-model.js";
export const PROFILE_READ_LIMIT=100;
const text=(v,max)=>typeof v==="string"&&v.length<=max?v:"";
const safeId=v=>noteDocumentId(v);
const projectAvailable=p=>p&&p.deleting!==true&&p.purging!==true&&p.status!=="deleting"&&p.status!=="purging";
const abort=()=>{throw Error("Private consultation unavailable");};
// Repeat the path check at the SDK boundary, not merely in the view model.
export function assertProfileReadPath(ownerUid,path,kind,count){
 safeId(ownerUid);
 if(!Array.isArray(path)||path[0]!=="users"||path[1]!==ownerUid)abort();
 if(kind==="collection"&&count===PROFILE_READ_LIMIT+1){
  if(path.length===3&&["projects","library"].includes(path[2]))return;
  if(path.length===5&&path[2]==="projects"&&["works","notes"].includes(path[4])){safeId(path[3]);return;}
 }
 if(kind==="document"&&count===undefined&&path.length===4&&path[2]==="projects"){safeId(path[3]);return;}
 abort();
}
// Read-only adapter over existing collections. Transport is injected for QA.
// A local guard is not a replacement for deployed server authorization.
export function createProfileResearchReader({ownerUid,signal,isCurrent,readCollection,readDocument}){
 safeId(ownerUid);
 if(!signal||typeof isCurrent!=="function"||typeof readCollection!=="function"||typeof readDocument!=="function")throw TypeError("Read port required");
 const account=["users",ownerUid];let projects=null;
 function check(viewSignal){if(signal.aborted||viewSignal?.aborted||!isCurrent())abort();}
 async function bounded(path,viewSignal){
  check(viewSignal);const records=await readCollection(path,PROFILE_READ_LIMIT+1);check(viewSignal);
  if(!Array.isArray(records)||records.length>PROFILE_READ_LIMIT+1)abort();
  const ids=new Set();
  for(const record of records){safeId(record.id);if(ids.has(record.id))abort();ids.add(record.id);}
  return {records:records.slice(0,PROFILE_READ_LIMIT),limited:records.length>PROFILE_READ_LIMIT};
 }
 async function listProjects(viewSignal){
  const data=await bounded([...account,"projects"],viewSignal);
  const items=data.records.filter(projectAvailable).map(p=>({id:p.id,title:text(p.title,240)||"Proyecto sin título",description:text(p.description,2400),question:text(p.researchQuestion,1200),status:text(p.status,30)}));
  check(viewSignal);projects=new Set(items.map(p=>p.id));return {items,limited:data.limited};
 }
 async function list(kind,projectId,viewSignal){
  check(viewSignal);
  if(kind==="library"){if(projectId!==null)abort();const data=await bounded([...account,"library"],viewSignal);return {items:data.records.map(work),limited:data.limited};}
  if(!["works","notes"].includes(kind)||!projects?.has(projectId))abort();
  const root=noteScope(ownerUid,projectId);
  if(!projectAvailable(await readDocument(root)))abort();check(viewSignal);
  const data=await bounded([...root,kind],viewSignal);
  if(!projectAvailable(await readDocument(root)))abort();check(viewSignal);
  return {items:data.records.map(kind==="works"?work:note),limited:data.limited};
 }
 function work(w){return {id:w.id,title:text(w.title??w.recordSnapshot?.title,600)||"Obra sin título",authors:(Array.isArray(w.authors??w.recordSnapshot?.authors)?(w.authors??w.recordSnapshot.authors):[]).slice(0,40).map(a=>text(typeof a==="string"?a:a?.name,300)).filter(Boolean).join("; "),year:Number.isInteger(w.year??w.recordSnapshot?.year)?String(w.year??w.recordSnapshot.year):""};}
 function note(n){
  if(n.schemaVersion!==NOTE_SCHEMA_VERSION||!NOTE_TYPES.includes(n.type)||!LOCATOR_TYPES.includes(n.locator?.type)||typeof n.body!=="string"||!n.body.trim()||n.body.length>24000||!text(n.source?.title,600)||typeof n.locator.value!=="string"||n.locator.value.length>120||n.type==="quote"&&!n.locator.value.trim())return {id:n.id,unavailable:true,title:"Nota no compatible"};
  return {id:n.id,title:text(n.title,240)||"Nota de investigación",type:n.type,body:n.body,source:n.source.title,locator:n.locator.value,locatorType:n.locator.type,edition:text(n.edition?.label,240),translator:text(n.edition?.translator,500)};
 }
 return Object.freeze({listProjects,list});
}
