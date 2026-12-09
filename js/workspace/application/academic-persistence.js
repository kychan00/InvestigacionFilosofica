import {createSyntheticResearchProtocol} from "../domain/research-protocol.js";
import {createSyntheticConceptProblemRegister} from "./concept-problem-register.js";
import {createSyntheticArgumentRegister} from "./argument-register.js";
import {createNotebookProjection} from "./notebook-projection.js";
import {createSyntheticAtlasBoard} from "./atlas-board-projection.js";
import {normalizeRelation,MAX_LINKS_PER_NOTE} from "../../research-notes-atlas-model.js";
import {boardPosition} from "../../research-notes-board-model.js";
import {workspaceDocumentPath,decodeWorkspaceRoot} from "./firestore-record-codec.js";
import {assertAccountUnfenced} from "./workspace-account-fence.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

export const ACADEMIC_COLLECTIONS=Object.freeze({concept:"wsConcepts",problem:"wsProblems",position:"wsPositions",argument:"wsArguments"});
export const ACADEMIC_MAX_DOCUMENTS=1000;
const kinds=Object.keys(ACADEMIC_COLLECTIONS),conceptKinds=kinds.slice(0,2),argumentKinds=kinds.slice(2);
const plain=v=>v!==null&&typeof v==="object"&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const exact=(v,k)=>plain(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const stamp=v=>exact(v,["seconds","nanoseconds"])&&Number.isSafeInteger(v.seconds)&&v.seconds>=0&&v.seconds<=253402300799&&Number.isSafeInteger(v.nanoseconds)&&v.nanoseconds>=0&&v.nanoseconds<1000000000;
const revision=v=>Number.isSafeInteger(v)&&v>=1&&v<=30;
export function academicRecordPath(uid,scope,kind,id,version){
 const root=workspaceDocumentPath(uid,scope,"wsPages",id).slice(0,-2);
 if(scope.scopeKind!=="project"||!kinds.includes(kind)||version!=="head"&&!revision(version))fail("INVALID","Registro académico incompatible.");
 // The separator is outside the domain ID alphabet, so IDs cannot collide.
 return Object.freeze([...root,ACADEMIC_COLLECTIONS[kind],id+"~"+version]);
}
function check(actor,request,obs){
 if(!actor||actor.emailVerified!==true)fail("UNAUTHENTICATED","Identidad verificada requerida.");
 const {uid}=actor,{scope,expectedActivationId}=request;
 academicRecordPath(uid,scope,"concept",expectedActivationId,"head");
 if(!exact(obs,["account","accountFence","scopeFence","root","complete","records","notebook"])||obs.complete!==true||!Array.isArray(obs.records)||obs.records.length>ACADEMIC_MAX_DOCUMENTS)fail("LIMIT","Inventario académico incompleto.");
 assertAccountUnfenced(obs.accountFence);
 if(obs.scopeFence!==null||!plain(obs.account)||obs.account.purging===true||obs.account.deleting===true||obs.account.status==="purging"||obs.root===null)fail("NOT_FOUND","Ámbito no disponible.");
 const root=decodeWorkspaceRoot(scope,obs.root);
 if(obs.root.workspaceActivationId!==expectedActivationId)fail("CONFLICT","Activación académica cambió.");
 const groups=new Map(),operations=new Map(),seen=new Set();
 for(const item of obs.records){
  if(!exact(item,["collection","id","data"])||!plain(item.data))fail("INVALID","Documento académico incompatible.");
  const d=item.data,{kind,id}=d,head=d.recordType==="head",version=head?"head":d.revision;
  const p=academicRecordPath(uid,scope,kind,id,version);
  if(item.collection!==p.at(-2)||item.id!==p.at(-1)||seen.has(JSON.stringify(p)))fail("INVALID","Identidad física académica incompatible.");
  seen.add(JSON.stringify(p));
  if(d.schemaVersion!==1||d.activationId!==expectedActivationId)fail("INVALID","Generación académica incompatible.");
  const k=kind+":"+id,g=groups.get(k)??{kind,id,head:null,revisions:new Map()};
  if(head){
   if(!exact(d,["recordType","schemaVersion","activationId","kind","id","revision","updatedAt"])||!revision(d.revision)||!stamp(d.updatedAt))fail("INVALID","Cabecera académica incompatible.");
   g.head=d.revision;
  }else{
   const imported=Object.hasOwn(d,"importedArchive");
   if(!exact(d,["recordType","schemaVersion","activationId","kind","id","revision","operationId","data","createdAt",...(imported?["importedArchive"]:[])])||d.recordType!=="revision"||!revision(d.revision)||!stamp(d.createdAt)||imported&&(d.importedArchive!==true||d.operationId!==null))fail("INVALID","Revisión académica incompatible.");
   if(!imported){academicRecordPath(uid,scope,kind,d.operationId,"head");if(operations.has(d.operationId))fail("INVALID","Operación académica duplicada.");}
   const record={kind,id,schemaVersion:1,revision:d.revision,data:d.data};
   g.revisions.set(d.revision,{record,imported});if(!imported)operations.set(d.operationId,record);
  }
  groups.set(k,g);
 }
 const histories=[];
 for(const g of groups.values()){
  if(g.head===null||g.revisions.size!==g.head)fail("INVALID","Historial académico incompleto.");
  const revisions=[];let liveHistory=false;
  for(let i=1;i<=g.head;i++){const row=g.revisions.get(i);if(!row||row.imported&&liveHistory)fail("INVALID","Falta una revisión académica o su procedencia es incompatible.");if(!row.imported)liveHistory=true;revisions.push(row.record);}
  histories.push({kind:g.kind,id:g.id,revisions});
 }
 const project={uid,id:scope.projectId,synthetic:true,researchQuestion:obs.root.researchQuestion??null};
 if(!exact(obs.notebook,["library","works","notes"])||Object.values(obs.notebook).some(v=>!Array.isArray(v)||v.length>200))fail("LIMIT","Proyección de fuentes fuera del presupuesto del laboratorio.");
 // Domain models are reused as validators for emulator observations, not
 // as an assertion that synthetic identity is production authorization.
 const projection=createNotebookProjection({uid,scope,snapshot:{...obs.notebook,uid,projectId:scope.projectId,synthetic:true}});
 const protocol=createSyntheticResearchProtocol({uid,scope,project});
 let concepts,args;
 try{
  concepts=createSyntheticConceptProblemRegister({uid,scope,protocol,readProjection:()=>projection,restoreHistories:histories.filter(h=>conceptKinds.includes(h.kind))});
  args=createSyntheticArgumentRegister({uid,scope,concepts,readProjection:()=>projection,restoreHistories:histories.filter(h=>argumentKinds.includes(h.kind))});
  return {uid,scope,root,project,projection,concepts,args,groups,operations,close(){args.close();concepts.close();protocol.close();}};
 }catch(error){args?.close();concepts?.close();protocol.close();throw error;}
}
const modelFor=(c,kind)=>conceptKinds.includes(kind)?c.concepts:c.args;
function snapshot(c){
 return freeze({writable:c.root.writable,histories:kinds.flatMap(kind=>{const r=modelFor(c,kind);return r.list(kind).map(row=>({kind,id:row.id,revisions:r.history(kind,row.id)}));}),relations:c.args.relations()});
}
export function readPersistedAcademic({actor,request,observation}){
 if(!exact(request,["scope","expectedActivationId"]))fail("INVALID","Lectura académica incompatible.");
 const c=check(actor,request,observation);try{return snapshot(c);}finally{c.close();}
}
export function planPersistedAcademicRevision({actor,request,observation}){
 if(!exact(request,["scope","expectedActivationId","kind","id","operationId","expectedRevision","data"])||!Number.isSafeInteger(request.expectedRevision)||request.expectedRevision<0||request.expectedRevision>30)fail("INVALID","Edición académica incompatible.");
 if(!actor||actor.emailVerified!==true)fail("UNAUTHENTICATED","Identidad verificada requerida.");
 const {kind,id,operationId,expectedRevision}=request;
 academicRecordPath(actor.uid,request.scope,kind,id,"head");academicRecordPath(actor.uid,request.scope,kind,operationId,"head");
 const c=check(actor,request,observation);
 try{
  const model=modelFor(c,kind),existing=c.groups.get(kind+":"+id),currentRevision=existing?.head??0,prior=c.operations.get(operationId);
  const result=(record,writes,replayed=false)=>freeze({protocol:"academic-revision-v1",authorized:false,record,currentRevision:writes.length?record.revision:currentRevision,replayed,writes});
  if(prior){
   if(prior.kind!==kind||prior.id!==id||prior.revision!==expectedRevision+1||!equal(prior.data,request.data))fail("CONFLICT","Identificador de operación reutilizado.");
   return result(prior,[],true);
  }
  if(!c.root.writable)fail("READ_ONLY","Proyecto no editable.");
  if(expectedRevision!==currentRevision)fail("CONFLICT","La formulación cambió.");
  const next=currentRevision===0?model.create(kind,id,request.data):model.revise(kind,id,{expectedRevision,data:request.data});
  if(next.revision===currentRevision)return result(next,[]);
  const common={schemaVersion:1,activationId:request.expectedActivationId,kind,id,revision:next.revision};
  const path=v=>academicRecordPath(c.uid,c.scope,kind,id,v);
  const writes=[
   {method:"create",path:path(next.revision),fields:{...common,recordType:"revision",operationId,data:next.data},serverTimestampFields:["createdAt"]},
   {method:currentRevision===0?"create":"update",path:path("head"),fields:{...common,recordType:"head"},serverTimestampFields:["updatedAt"]}
  ];
  if(observation.records.length+(currentRevision===0?2:1)>ACADEMIC_MAX_DOCUMENTS)fail("LIMIT","Inventario académico lleno; no se descarta historial.");
  return result(next,writes);
 }finally{c.close();}
}

// Coherent read-only graph over the canonical notebook and academic records.
// No graph-wide durable revision is invented from unrelated legacy writes.
export function readPersistedAtlasBoard({actor,request,observation,graph}){
 if(!exact(request,["scope","expectedActivationId"]))fail("INVALID","Lectura gráfica incompatible.");
 if(!exact(graph,["complete","noteLinks","noteBoards"])||graph.complete!==true||
    !Array.isArray(graph.noteLinks)||graph.noteLinks.length>3000||
    !Array.isArray(graph.noteBoards)||graph.noteBoards.length>200)fail("LIMIT","Inventario gráfico incompleto.");
 const c=check(actor,request,observation);
 let model;
 try{
  const notes=observation.notebook.notes,expected=new Map(notes.map(n=>[n.id,new Set()]));
  if(expected.size!==notes.length)fail("INVALID","Identidad de anotación duplicada.");
  const links=[],ids=new Set();
  for(const row of graph.noteLinks){
   if(!exact(row,["id","data"])||!plain(row.data))fail("INVALID","Relación física incompatible.");
   let link;try{link=normalizeRelation(row.data);}catch{fail("INVALID","Relación física incompatible.");}
   if(row.id!==link.id||row.data.id!==row.id||ids.has(row.id)||!expected.has(link.fromId)||!expected.has(link.toId))fail("INVALID","Identidad o extremos de relación incompatibles.");
   // Do not assign synthetic suggestion provenance to legacy documents.
   ids.add(row.id);links.push(link);
   for(const id of [link.fromId,link.toId])expected.get(id).add(row.id);
  }
  for(const n of notes){
   const actual=n.linkIds??[];
   if(!Array.isArray(actual)||actual.length>MAX_LINKS_PER_NOTE||new Set(actual).size!==actual.length||
      expected.get(n.id).size!==actual.length||actual.some(id=>!expected.get(n.id).has(id)))fail("INVALID","Índice de relaciones de nota divergente.");
  }
  const boards=new Map();
  for(const row of graph.noteBoards){
   if(!exact(row,["id","data"])||!plain(row.data)||!expected.has(row.id)||boards.has(row.id))fail("INVALID","Posición física incompatible.");
   let p;try{p=boardPosition(row.data);}catch{fail("INVALID","Posición física incompatible.");}
   if(p.x!==row.data.x||p.y!==row.data.y)fail("INVALID","Coordenada de mundo no canónica.");
   boards.set(row.id,p);
  }
  model=createSyntheticAtlasBoard({uid:c.uid,scope:c.scope,snapshot:{uid:c.uid,projectId:c.scope.projectId,synthetic:true,
   notes,noteLinks:links,noteBoards:boards},readProjection:()=>c.projection,concepts:c.concepts,arguments:c.args});
  const {atlas,board}=model.view(c.project);
  return freeze({environment:"emulator",readOnly:true,projectWritable:c.root.writable,atlas,board});
 }finally{model?.close();c.close();}
}
