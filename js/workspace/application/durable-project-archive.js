import {captureProjectArchive} from "./project-archive.js";
import {encodeWorkspaceBackup} from "./workspace-backup.js";
import {decodeWorkspaceRoot,decodePageRecord,decodeBlockRecord,decodeCheckpointRecord,validateCompletePageTree,workspaceDocumentPath} from "./firestore-record-codec.js";
import {readPersistedProtocol} from "./protocol-persistence.js";
import {readPersistedAcademic,readPersistedAtlasBoard} from "./academic-persistence.js";
import {readPersistedOrganization} from "./organization-persistence.js";
import {readPersistedReading} from "./reading-persistence-contract.js";
import {reconcileReadingBibliographies} from "./reading-bibliography-core.js";
import {createNotebookProjection} from "./notebook-projection.js";
import {createSyntheticResearchProtocol} from "../domain/research-protocol.js";
import {createSyntheticConceptProblemRegister} from "./concept-problem-register.js";
import {createSyntheticArgumentRegister} from "./argument-register.js";
import {createSyntheticAtlasBoard} from "./atlas-board-projection.js";
import {createSyntheticReadingPlan} from "./reading-plan.js";
import {createSyntheticReadingBibliography} from "./reading-bibliography.js";
import {createSyntheticResearchOrganization} from "./research-organization.js";
import {normalizeRelation} from "../../research-notes-atlas-model.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

const exact=(o,k)=>o&&typeof o==="object"&&!Array.isArray(o)&&[Object.prototype,null].includes(Object.getPrototypeOf(o))&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const kinds=["concept","problem"];
const MAX_PAGES=500,MAX_BLOCKS=2000,MAX_CHECKPOINTS=1000;
export const ARCHIVE_COLLECTION_LIMITS=Object.freeze({wsPages:MAX_PAGES,wsBlocks:MAX_BLOCKS,wsRevisions:MAX_CHECKPOINTS});
const emptyReading=()=>({role:null,status:null,currentPage:null,totalPages:null});
function rows(value,max){
 if(!Array.isArray(value)||value.length>max)fail("LIMIT","Inventario del respaldo fuera de límite.");
 if(value.some(r=>!exact(r,["id","data"]))||new Set(value.map(r=>r.id)).size!==value.length)fail("INVALID","Inventario del respaldo incompatible.");
 return value;
}
// The adapter must read every part in one trusted transaction. This pure
// composer does not authorize access or establish snapshot atomicity itself.
export function capturePersistedProjectArchive({actor,request,observation}){
 if(!actor||actor.emailVerified!==true)fail("UNAUTHENTICATED","Identidad verificada requerida.");
 if(!exact(request,["scope","expectedActivationId"])||request.scope?.scopeKind!=="project")fail("INVALID","Respaldo de proyecto requerido.");
 const {uid}=actor,{scope}=request;
 workspaceDocumentPath(uid,scope,"wsPages",request.expectedActivationId);
 if(!exact(observation,["account","accountFence","scopeFence","root","complete","workspace","protocol","academic","organization","notebook","graph","bibliographies"])||observation.complete!==true)fail("INVALID","Captura durable incompleta.");
 const {account,accountFence,scopeFence,root}=observation;
 const common={account,accountFence,scopeFence,root,complete:true};
 // Validate lifecycle before interpreting private content.
 const protocolRead=readPersistedProtocol({actor,request,observation:{...common,records:observation.protocol}});
 const academicObservation={...common,records:observation.academic,notebook:observation.notebook};
 const academicRead=readPersistedAcademic({actor,request,observation:academicObservation});
 const organizationRead=readPersistedOrganization({actor,request,observation:{...common,records:observation.organization}});
 readPersistedAtlasBoard({actor,request,observation:academicObservation,graph:observation.graph});
 const decoded=decodeWorkspaceRoot(scope,root),w=observation.workspace;
 if(!exact(w,["wsPages","wsBlocks","wsRevisions"]))fail("INVALID","Contenido de respaldo incompleto.");
 const pages=rows(w.wsPages,MAX_PAGES).map(r=>decodePageRecord(r.id,r.data));
 const tree=validateCompletePageTree(pages),blocks=rows(w.wsBlocks,MAX_BLOCKS).map(r=>decodeBlockRecord(r.id,r.data,scope).record);
 if(blocks.some(b=>!tree.get(b.pageId)))fail("INVALID","Bloque sin página.");
 const checkpoints=rows(w.wsRevisions,MAX_CHECKPOINTS).map(r=>decodeCheckpointRecord(r.id,r.data,scope).record);
 const confirmed={treeRevision:decoded.treeRevision,pages:tree.snapshot(),documents:pages.map(p=>({pageId:p.record.id,structureRevision:p.metadata.structureRevision,blocks:blocks.filter(b=>b.pageId===p.record.id).sort((a,b)=>a.rank-b.rank||a.id.localeCompare(b.id))})),checkpoints};
 const workspaceText=encodeWorkspaceBackup({scope,confirmed,pending:[],uncertain:null});
 const notebook=observation.notebook;
 const bibliographies=reconcileReadingBibliographies({works:notebook.works,worksAfter:notebook.works,observations:observation.bibliographies});
 const snapshot={...notebook,uid,projectId:scope.projectId,synthetic:true,bibliographies,
  noteLinks:observation.graph.noteLinks.map(r=>normalizeRelation(r.data)),
  noteBoards:new Map(observation.graph.noteBoards.map(r=>[r.id,{x:r.data.x,y:r.data.y}]))};
 const projection=createNotebookProjection({uid,scope,snapshot}),readProjection=()=>projection;
 const project={uid,id:scope.projectId,synthetic:true,researchQuestion:protocolRead.question};
 const opened=[];
 const track=model=>{opened.push(model);return model;};
 try{
  const protocol=track(createSyntheticResearchProtocol({uid,scope,project,templateId:protocolRead.history[0].state.templateId}));
  if(!equal(protocol.get(),protocolRead.history[0]))fail("INVALID","Protocolo inicial incompatible.");
  for(const r of protocolRead.history.slice(1))if(!equal(protocol.revise({expectedRevision:r.revision-1,state:r.state}),r))fail("INVALID","Historial de protocolo incompatible.");
  const concepts=track(createSyntheticConceptProblemRegister({uid,scope,protocol,readProjection,restoreHistories:academicRead.histories.filter(h=>kinds.includes(h.kind))}));
  const args=track(createSyntheticArgumentRegister({uid,scope,concepts,readProjection,restoreHistories:academicRead.histories.filter(h=>!kinds.includes(h.kind))}));
  const readings=notebook.works.map(w=>{
   const r=readPersistedReading(w.wsReading);
   return {id:w.id,revision:r.record?.revision??0,state:r.record?.state??emptyReading()};
  });
  const readingPlan=track(createSyntheticReadingPlan({uid,scope,projection,restoreRows:readings}));
  const bibliography=track(createSyntheticReadingBibliography({uid,scope,snapshot}));
  const graph=track(createSyntheticAtlasBoard({uid,scope,snapshot,readProjection,concepts,arguments:args}));
  const organization=track(createSyntheticResearchOrganization({uid,scope,restoreState:organizationRead.state}));
  const archive=captureProjectArchive({uid,scope,project,snapshot,readProjection,workspaceText,protocol,concepts,arguments:args,readingPlan,bibliography,graph,organization});
  // Archive graph revision 0 is a format-local value, not a remote CAS.
  // Workspace and academic operation receipts/authority are not portable.
  return Object.freeze({...archive,environment:"emulator",confirmedOnly:true,graphRevisionAuthority:false,restoreMode:"isolatedPreview"});
 }finally{for(const model of opened.reverse())model.close();}
}
