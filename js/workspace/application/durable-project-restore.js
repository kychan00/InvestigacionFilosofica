import {captureProjectArchive,decodeProjectArchive} from "./project-archive.js";
import {prepareSyntheticProjectRestore} from "./project-restore.js";
import {encodeWorkspaceBackup} from "./workspace-backup.js";
import {createSyntheticResearchOrganization} from "./research-organization.js";
import {isKnownBlock} from "../domain/block-schema.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};

// V2 stores current tasks and their technical journal, not the complete
// historical mutation payloads. Only unedited tasks can be reconstructed
// without fabricating previous titles, dates, or command chronology.
function organizationCommands({uid,scope,state}){
 if(state.tasks.some(t=>t.revision!==1))return null;
 const model=createSyntheticResearchOrganization({uid,scope}),commands=[];
 try{
  const tasks=new Map(state.tasks.map(t=>[t.id,t]));
  for(const entry of state.journal){
   const expectedRevision=model.exportState().revision;
   let command;
   if(entry.kind==="reflection")command={kind:"addReflection",expectedRevision,body:entry.body,day:entry.day};
   else{
    if(entry.event!=="taskCreated")return null;
    const {title,detail,dueOn}=tasks.get(entry.taskId).data;
    command={kind:"createTask",expectedRevision,id:entry.taskId,title,detail,dueOn};
   }
   const {kind,...args}=command;model[kind](args);commands.push(command);
  }
  return equal(model.exportState(),state)?commands:null;
 }finally{model.close();}
}
function inventory(d){
 const w=d.workspace.confirmed,n=d.notebook,a=d.academic,g=d.graph,o=d.organization;
 return {pages:w.pages.length,blocks:w.documents.reduce((n,r)=>n+r.blocks.length,0),checkpoints:w.checkpoints.length,
  library:n.library.length,works:n.works.length,notes:n.notes.length,readings:n.readings.length,bibliographies:n.bibliographies.length,
  protocol:a.protocol.length,concepts:a.concepts.map(r=>[r.kind,r.revisions.length]).sort(),
  arguments:a.arguments.map(r=>[r.kind,r.revisions.length]).sort(),links:g.noteLinks.length,positions:g.noteBoards.length,
  organizationRevision:o.revision,tasks:o.tasks.length,journal:o.journal.length};
}
// Pure preparation of the destination, not a write permit. The later trusted
// adapter must recheck fences, absence of the destination and physical limits.
// No credentials, receipts or existing destination identities are portable.
export function prepareDurableProjectRestore({text,actor,targetScope,allocateId}){
 const {data:source}=decodeProjectArchive(text);
 if(source.schemaVersion!==2)fail("UNSUPPORTED","La restauración durable requiere un archivo V2.");
 if(source.workspace.pending.length||source.workspace.uncertain!==null)fail("INVALID","Resuelva por separado los borradores y operaciones inciertas.");
 if(source.graph.revision!==0)fail("UNSUPPORTED","La revisión gráfica local no es autoridad durable.");
 const preview=prepareSyntheticProjectRestore({text,actor,targetScope,allocateId});
 let restored;
 try{
  if(!preview.report.ready)fail("INVALID","La vista previa de destino requiere revisión.");
  restored=preview.confirm({confirmed:true});
  const r=restored,scope=r.scope;
  const workspaceText=encodeWorkspaceBackup({scope,confirmed:r.session.readBackup()});
  const target=captureProjectArchive({uid:actor.uid,scope,project:r.project,snapshot:r.snapshot,readProjection:()=>r.projection,
   workspaceText,protocol:r.protocol,concepts:r.concepts,arguments:r.arguments,readingPlan:r.readingPlan,
   bibliography:r.bibliography,graph:r.graph,organization:r.organization});
  const {data:destination}=decodeProjectArchive(target.text);
  if(!equal(inventory(source),inventory(destination)))fail("INVALID","La preparación alteró el inventario académico.");
  const w=destination.workspace.confirmed,blockers=[];
  // The portable checkpoint omits the physical sourceCheckpointId for a
  // restoreCheckpoint. Do not guess it from dates, revision or block ID.
  if(w.checkpoints.some(h=>h.reason==="restoreCheckpoint"))blockers.push("CHECKPOINT_SOURCE_PROVENANCE");
  // The physical encoder currently rejects versions outside isKnownBlock,
  // even when the archive preview can display them.
  if([...w.documents.flatMap(d=>d.blocks),...w.checkpoints.map(h=>h.snapshot)].some(b=>!isKnownBlock(b)))blockers.push("PHYSICAL_BLOCK_VERSION");
  const commands=organizationCommands({uid:actor.uid,scope,state:destination.organization});
  if(commands===null)blockers.push("ORGANIZATION_IMPORTED_BASELINE");
  return freeze({protocol:"durable-project-restore-preparation-v1",authorized:false,sourceScope:source.scope,targetScope:scope,
   targetArchive:target.text,idMap:preview.idMap,unavailableReferences:preview.report.unavailableReferences,
   organizationCommands:commands,physicalBlockers:blockers,requiresReview:true});
 }finally{if(restored)restored.close();else preview.cancel();}
}
