import {captureProjectArchive,decodeProjectArchive} from "./project-archive.js";
import {prepareSyntheticProjectRestore} from "./project-restore.js";
import {encodeWorkspaceBackup} from "./workspace-backup.js";
import {planImportedOrganizationBaseline} from "./organization-persistence.js";
import {encodeImportedBlockRecord,encodeImportedCheckpointRecord} from "./firestore-record-codec.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};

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
  // Prove import-only physical compatibility without enabling ordinary
  // writes to V2 citations or inventing historical operational authority.
  const previewTime={seconds:0,nanoseconds:0};
  for(const d of w.documents)for(const b of d.blocks)encodeImportedBlockRecord(b,{createdAt:previewTime,updatedAt:previewTime},scope);
  for(const h of w.checkpoints)encodeImportedCheckpointRecord(h,scope);
  const provenanceUnavailable=w.checkpoints.filter(h=>h.reason==="restoreCheckpoint").map(h=>h.id);
  const unavailableNoteRevisions=(preview.report.workspace.unavailable??[]).filter(r=>r.unavailableNoteRevisions.length).map(r=>({from:r.from,to:r.to,revisions:r.unavailableNoteRevisions}));
  // Validate physical baseline capacity now; activation and actual writes
  // belong exclusively to the later trusted destination transaction.
  planImportedOrganizationBaseline({actor,request:{scope,expectedActivationId:"restore-preview"},state:destination.organization});
  return freeze({protocol:"durable-project-restore-preparation-v1",authorized:false,sourceScope:source.scope,targetScope:scope,
   targetArchive:target.text,idMap:preview.idMap,unavailableReferences:preview.report.unavailableReferences,unavailableNoteRevisions,
   organizationBaseline:destination.organization,physicalBlockers:blockers,checkpointProvenanceUnavailable:provenanceUnavailable,requiresReview:true});
 }finally{if(restored)restored.close();else preview.cancel();}
}
