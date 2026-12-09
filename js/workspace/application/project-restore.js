import {createSyntheticResearchOrganization} from "./research-organization.js";
import {decodeProjectArchive} from "./project-archive.js";
import {createMemoryWorkspaceRepository} from "./memory-workspace-repository.js";
import {createNotebookProjection} from "./notebook-projection.js";
import {createSyntheticResearchProtocol} from "../domain/research-protocol.js";
import {createSyntheticConceptProblemRegister} from "./concept-problem-register.js";
import {createSyntheticArgumentRegister} from "./argument-register.js";
import {createSyntheticReadingPlan} from "./reading-plan.js";
import {createSyntheticReadingBibliography} from "./reading-bibliography.js";
import {createSyntheticAtlasBoard} from "./atlas-board-projection.js";
import {normalizeRelation} from "../../research-notes-atlas-model.js";
import {validBlockId,validateScope} from "../domain/block-schema.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const key=(kind,id)=>JSON.stringify([kind,id]);
const safe=v=>validBlockId(v)&&!/^__.*__$/.test(v)&&!["constructor","prototype"].includes(v);
const externalKinds=["workProject","workLibrary","note","bibliography"];
const academicKinds=["concept","problem","position","argument"];
const clone=v=>JSON.parse(JSON.stringify(v));
// Local restore into a brand new repository and notebook fixture, not an
// account import, and never a write to the source repository.
export function prepareSyntheticProjectRestore({text,actor,targetScope,allocateId}){
 if(actor?.emailVerified!==true||!safe(actor.uid))fail("UNAUTHENTICATED","Actor sintético verificado requerido.");
 if(typeof allocateId!=="function")fail("INVALID","Asignador de identidades requerido.");
 const {data,summary}=decodeProjectArchive(text),scope=freeze({...validateScope(targetScope)}),uid=actor.uid;
 if(scope.scopeKind!=="project"||equal(scope,data.scope))fail("INVALID","Seleccione un proyecto nuevo.");
 if(!summary.workspaceSchemaRestorable)fail("UNSUPPORTED","Hay bloques de versión desconocida; conserve el archivo original.");
 const n=data.notebook,a=data.academic,w=data.workspace.confirmed;
 const originalIds=new Set([data.scope.projectId,...w.pages.map(r=>r.id),...w.documents.flatMap(d=>d.blocks.map(r=>r.id)),...w.checkpoints.map(r=>r.id),
  ...n.library.map(r=>r.id),...n.works.map(r=>r.id),...n.notes.flatMap(r=>[r.id,r.source.workId]),...a.concepts.map(r=>r.id),...a.arguments.map(r=>r.id),...(data.organization?.tasks??[]).map(r=>r.id)]);
 // Reserve dangling IDs as well; no new record may impersonate one.
 const stack=[data.workspace,a];
 while(stack.length){const v=stack.pop();if(!v||typeof v!=="object")continue;if(typeof v.id==="string")originalIds.add(v.id);for(const x of Object.values(v))if(x&&typeof x==="object")stack.push(x);}
 if(originalIds.has(scope.projectId))fail("INVALID","El proyecto de destino requiere identidad nueva.");
 const allocated=new Map(),used=new Set([scope.projectId]);
 function alloc(kind,id){
  const k=key(kind,id);if(allocated.has(k))return allocated.get(k).next;
  const next=allocateId(kind,id);if(!safe(next)||used.has(next)||originalIds.has(next))fail("INVALID","Identidad de restauración no nueva o duplicada.");
  used.add(next);allocated.set(k,{kind,source:id,next});return next;
 }
 for(const [kind,rows] of [["workLibrary",n.library],["workProject",n.works],["note",n.notes]])for(const row of rows)alloc(kind,row.id);
 for(const row of [...a.concepts,...a.arguments])alloc(row.kind,row.id);
 const sourceExists=new Set([...n.library.map(r=>key("workLibrary",r.id)),...n.works.map(r=>key("workProject",r.id)),...n.notes.map(r=>key("note",r.id)),...[...a.concepts,...a.arguments].map(r=>key(r.kind,r.id))]);
 const missing=new Map();
 function remapRef(r,allowed){
  if(!r||!allowed.includes(r.kind)||!safe(r.id))fail("INVALID","Referencia del archivo incompatible.");
  const library=r.kind==="workLibrary"||r.kind==="bibliography";
  const keys=library?["kind","scopeKind","id"]:["kind","scopeKind","projectId","id"];
  if(Object.keys(r).length!==keys.length||keys.some(k=>!Object.hasOwn(r,k))||(library?r.scopeKind!=="library":r.scopeKind!=="project"||r.projectId!==data.scope.projectId))fail("INVALID","Referencia a otro ámbito.");
  const k=key(r.kind,r.id),next=alloc(r.kind,r.id);
  const dest=library?{kind:r.kind,scopeKind:"library",id:next}:{kind:r.kind,...scope,id:next};
  if(!sourceExists.has(k)){
   if(academicKinds.includes(r.kind))fail("NOT_FOUND","Objeto académico ausente en el archivo.");
   missing.set(k,{from:{...r},to:dest});
  }
  return dest;
 }
 function restoreWork(r,kind){return {...r.source,workId:alloc(kind,r.id),id:alloc(kind,r.id),pages:r.source.publicationPages,referenceUrl:r.source.url};}
 const snapshot={uid,synthetic:true,projectId:scope.projectId,
  library:n.library.map(r=>restoreWork(r,"workLibrary")),works:n.works.map(r=>restoreWork(r,"workProject")),
  notes:n.notes.map(r=>({...r,id:alloc("note",r.id),source:{...r.source,workId:remapRef({kind:"workProject",...data.scope,id:r.source.workId},externalKinds).id}})),
  bibliographies:n.bibliographies.map(r=>({...r,id:alloc("workProject",r.id)})),
  noteLinks:data.graph.noteLinks.map(l=>({...l,...normalizeRelation({...l,fromId:alloc("note",l.fromId),toId:alloc("note",l.toId)})})),
  noteBoards:new Map(data.graph.noteBoards.map(r=>[alloc("note",r.id),{...r.position}]))};
 const projection=createNotebookProjection({uid,scope,snapshot}),readProjection=()=>projection;
 if(projection.issues().length)fail("INVALID","Cuaderno restaurado incompatible.");
 const project=freeze({uid,id:scope.projectId,synthetic:true,researchQuestion:data.project.researchQuestion});
 const protocol=createSyntheticResearchProtocol({uid,scope,project,templateId:a.protocol[0].state.templateId});
 if(!equal(protocol.get(),a.protocol[0]))fail("INVALID","Estado inicial de protocolo incompatible.");
 for(const row of a.protocol.slice(1)){const next=protocol.revise({expectedRevision:row.revision-1,state:row.state});if(!equal(next,row))fail("INVALID","Revisión de protocolo no canónica.");}
 function histories(rows,transform){
  return rows.map(h=>({kind:h.kind,id:alloc(h.kind,h.id),revisions:h.revisions.map(r=>({...r,id:alloc(h.kind,h.id),data:transform(h.kind,clone(r.data))}))}));
 }
 const conceptRows=histories(a.concepts,(kind,d)=>{
  if(kind==="concept"){
   if(!Array.isArray(d.definitions))fail("INVALID","Definiciones incompatibles.");
   for(const v of d.definitions)if(v.sourceRef!==null)v.sourceRef=remapRef(v.sourceRef,externalKinds.filter(k=>k!=="bibliography"));
  }else if(d.parentProblemId!==null)d.parentProblemId=remapRef({kind:"problem",...data.scope,id:d.parentProblemId},academicKinds).id;
  return d;
 });
 const concepts=createSyntheticConceptProblemRegister({uid,scope,protocol,readProjection,restoreHistories:conceptRows});
 const refs=values=>{if(!Array.isArray(values))fail("INVALID","Evidencia incompatible.");return values.map(r=>remapRef(r,externalKinds.filter(k=>k!=="bibliography")));};
 const argumentRows=histories(a.arguments,(_kind,d)=>{
  if(d.problemRef!==null)d.problemRef=remapRef(d.problemRef,["problem"]);
  d.evidenceRefs=refs(d.evidenceRefs);
  if(!Array.isArray(d.links))fail("INVALID","Relaciones incompatibles.");
  for(const l of d.links){l.to=remapRef(l.to,academicKinds);l.evidenceRefs=refs(l.evidenceRefs);}
  return d;
 });
 const args=createSyntheticArgumentRegister({uid,scope,concepts,readProjection,restoreHistories:argumentRows});
 const readingPlan=createSyntheticReadingPlan({uid,scope,projection,restoreRows:n.readings.map(r=>({...r,id:alloc("workProject",r.id)}))});
 const bibliography=createSyntheticReadingBibliography({uid,scope,snapshot});
 if(bibliography.issues().length)fail("INVALID","Bibliografía restaurada incompatible.");
 const graph=createSyntheticAtlasBoard({uid,scope,snapshot,readProjection,concepts,arguments:args,restoreRevision:data.graph.revision});
 graph.view(project);
 const org=data.organization;
 const organization=createSyntheticResearchOrganization({uid,scope,restoreState:org?{...org,tasks:org.tasks.map(r=>({...r,id:alloc("task",r.id)})),journal:org.journal.map(e=>e.kind==="technical"?{...e,taskId:alloc("task",e.taskId)}:{...e})}:null});
 const mappings=new Map();
 function includeRef(r){if(!r||r.kind==="page")return;const dest=remapRef(r,externalKinds);mappings.set(key(r.kind,r.id),{from:r,to:dest});}
 for(const b of [...w.documents.flatMap(d=>d.blocks),...w.checkpoints.map(h=>h.snapshot)]){
  if(["workRef","noteRef","pageRef"].includes(b.type))includeRef(b.payload.ref);
  if(b.type==="citationRef"){includeRef(b.payload.sourceRef);if(b.payload.noteRef)includeRef(b.payload.noteRef);}
 }
 const targetCatalog=[...projection.entries("workRef"),...projection.entries("noteRef")].map(e=>{
  const ref=e.payload.ref,item=projection.resolve(ref);
  return {ref,revisions:ref.kind==="note"&&Number.isSafeInteger(item.revision)?[item.revision]:[]};
 });
 const repo=createMemoryWorkspaceRepository({synthetic:true,roots:[]});
 const plan=repo.control.prepareImport({actor:{uid,emailVerified:true},targetScope:scope,text:JSON.stringify(data.workspace),allocateId:alloc,mappings:[...mappings.values()],targetCatalog,archiveFixture:true});
 const report=freeze({ready:plan.report.ready,scope,sourceScope:data.scope,workspace:plan.report,unavailableReferences:[...missing.values()],requiresReview:true,synthetic:true});
 const idMap=freeze([...allocated.values()].map(r=>({...r})));
 let state="prepared";
 function closeModels(){organization.close();graph.close();readingPlan.close();bibliography.close();args.close();concepts.close();protocol.close();repo.control.closeAll();}
 function cancel(){if(state!=="prepared")return false;state="cancelled";closeModels();return true;}
 function confirm({confirmed}={}){
  if(state!=="prepared"||confirmed!==true||!report.ready)fail("INVALID","Confirme un plan de restauración vigente y completo.");
  repo.control.commitImport(plan);state="restored";
  const session=repo.connect({uid,emailVerified:true},scope);
  return Object.freeze({project,scope,snapshot,projection,protocol,concepts,arguments:args,readingPlan,bibliography,graph,organization,session,recovery:plan.recovery,close(){if(state==="restored"){state="closed";closeModels();}}});
 }
 return Object.freeze({report,idMap,confirm,cancel});
}
