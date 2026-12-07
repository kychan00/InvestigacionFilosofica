import {decodeWorkspaceBackup,encodeWorkspaceBackup} from "./workspace-backup.js";
import {validBlockId,validateScope} from "../domain/block-schema.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const key=ref=>JSON.stringify([ref.kind,ref.scopeKind,ref.projectId??null,ref.id]);
const shape=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function validExternal(ref,scope){
  if(!ref||!validBlockId(ref.id)||!["workLibrary","bibliography","workProject","note"].includes(ref.kind))fail("INVALID","Referencia externa inválida.");
  const library=["workLibrary","bibliography"].includes(ref.kind);
  if(library?(!shape(ref,["kind","scopeKind","id"])||ref.scopeKind!=="library"):
    (!shape(ref,["kind","scopeKind","projectId","id"])||scope.scopeKind!=="project"||ref.scopeKind!=="project"||ref.projectId!==scope.projectId))fail("INVALID","Ámbito de referencia incompatible.");
}
function visitRefs(b,fn){
  const p=b.payload;
  if(["pageRef","workRef","noteRef"].includes(b.type))fn(p.ref,null);
  if(b.type==="citationRef"){fn(p.sourceRef,null);if(p.noteRef)fn(p.noteRef,p.noteRevision??null);}
}
// Dry-run only. The destination catalog is supplied by a trusted synthetic harness.
export function planWorkspaceImport(options){return planImport(options,false);}
// Only for a new, isolated archive fixture. Missing references retain a reserved
// destination identity, never a fabricated catalog entry or evidence revision.
export function planArchivedWorkspaceImport(options){return planImport(options,true);}
function planImport({text,targetScope,allocateId,mappings=[],targetCatalog=[]},archiveMode){
  const {data,summary}=decodeWorkspaceBackup(text),scope={...validateScope(targetScope)};
  if(!(archiveMode?summary.archiveRestorable:summary.restorable))fail("UNSUPPORTED","El respaldo contiene versiones de bloque desconocidas.");
  if(equal(scope,data.scope))fail("INVALID","Seleccione un ámbito nuevo distinto del origen.");
  if(typeof allocateId!=="function"||!Array.isArray(mappings)||!Array.isArray(targetCatalog))fail("INVALID","Configuración de importación inválida.");
  const source=data.confirmed,pageMap=new Map(),blockMap=new Map(),checkpointMap=new Map(),used=new Set();
  const originalIds=new Set([...source.pages.map(p=>p.id),...source.documents.flatMap(d=>d.blocks.map(b=>b.id)),...source.checkpoints.map(h=>h.id)]);
  function allocate(map,kind,id){
    const next=allocateId(kind,id);
    if(!validBlockId(next)||used.has(next)||originalIds.has(next))fail("INVALID","La importación requiere identidades nuevas y únicas.");
    used.add(next);map.set(id,next);
  }
  for(const p of source.pages)allocate(pageMap,"page",p.id);
  for(const d of source.documents)for(const b of d.blocks)allocate(blockMap,"block",b.id);
  for(const h of source.checkpoints)allocate(checkpointMap,"checkpoint",h.id);
  const catalog=new Map();
  for(const entry of targetCatalog){
    if(!shape(entry,["ref","revisions"])||!Array.isArray(entry.revisions)||entry.revisions.some(r=>!Number.isSafeInteger(r)||r<1))fail("INVALID","Catálogo de destino inválido.");
    validExternal(entry.ref,scope);const k=key(entry.ref);
    if(catalog.has(k))fail("INVALID","Referencia duplicada en catálogo.");
    catalog.set(k,new Set(entry.revisions));
  }
  const external=new Map(),missingPages=new Map();
  for(const b of [...source.documents.flatMap(d=>d.blocks),...source.checkpoints.map(h=>h.snapshot)]){
    visitRefs(b,(ref,noteRevision)=>{
      if(ref.kind==="page"){if(!pageMap.has(ref.id))missingPages.set(key(ref),ref);}
      else{
        const k=key(ref),entry=external.get(k)??{ref,revisions:new Set()};
        if(noteRevision!==null)entry.revisions.add(noteRevision);
        external.set(k,entry);
      }
    });
  }
  const choices=new Map(),unavailable=[],destinations=new Set();
  for(const mapping of mappings){
    if(!shape(mapping,["from","to"]))fail("INVALID","Correspondencia inválida.");
    validExternal(mapping.from,data.scope);validExternal(mapping.to,scope);
    const k=key(mapping.from),destination=key(mapping.to),entry=external.get(k);
    if(!entry||choices.has(k)||mapping.from.kind!==mapping.to.kind||!archiveMode&&!catalog.has(destination))fail("INVALID","Correspondencia externa no verificada.");
    if(archiveMode){if(destinations.has(destination))fail("INVALID","Correspondencia de archivo no inyectiva.");destinations.add(destination);}
    const revisions=catalog.get(destination),missing=[...entry.revisions].filter(rev=>!revisions?.has(rev));
    if(missing.length&&!archiveMode)fail("INVALID","Revisión histórica de nota no disponible en destino.");
    if(archiveMode&&(!revisions||missing.length))unavailable.push({from:{...mapping.from},to:{...mapping.to},recordUnavailable:!revisions,unavailableNoteRevisions:missing});
    choices.set(k,{...mapping.to});
  }
  const unresolved=[...external].filter(([k])=>!choices.has(k)).map(([,e])=>({ref:{...e.ref},requiredNoteRevisions:[...e.revisions]}));
  const unresolvedPages=[...missingPages.values()].map(ref=>({...ref}));
  const report={...summary,unresolved,unresolvedPages,targetScope:scope,...(archiveMode?{unavailable,restorable:summary.archiveRestorable}:{}),ready:unresolved.length===0&&unresolvedPages.length===0};
  const idMap={pages:[...pageMap],blocks:[...blockMap],checkpoints:[...checkpointMap]};
  if(!report.ready)return freeze({report,idMap,confirmed:null,recovery:null});
  function remap(ref){return ref.kind==="page"?{kind:"page",...scope,id:pageMap.get(ref.id)}:{...choices.get(key(ref))};}
  function block(b){
    let payload=JSON.parse(JSON.stringify(b.payload));
    if(["pageRef","workRef","noteRef"].includes(b.type))payload.ref=remap(payload.ref);
    if(b.type==="citationRef"){payload.sourceRef=remap(payload.sourceRef);if(payload.noteRef)payload.noteRef=remap(payload.noteRef);if(b.typeVersion===2)payload.sourceSnapshot.workId=payload.sourceRef.id;}
    return {...b,id:blockMap.get(b.id),pageId:pageMap.get(b.pageId),payload};
  }
  const confirmed={treeRevision:source.treeRevision,
    pages:source.pages.map(p=>({...p,id:pageMap.get(p.id),parentPageId:p.parentPageId===null?null:pageMap.get(p.parentPageId)})),
    documents:source.documents.map(d=>({...d,pageId:pageMap.get(d.pageId),blocks:d.blocks.map(block)})),
    checkpoints:source.checkpoints.map(h=>({...h,id:checkpointMap.get(h.id),blockId:blockMap.get(h.blockId),pageId:pageMap.get(h.pageId),snapshot:block(h.snapshot)}))};
  const checked=decodeWorkspaceBackup(encodeWorkspaceBackup({scope,confirmed})).data.confirmed;
  const recovery={sourceScope:data.scope,targetScope:scope,drafts:data.pending.flatMap(p=>p.blocks.map(b=>({
    sourcePageId:p.pageId,sourceBlockId:b.blockId,pageId:pageMap.get(p.pageId),blockId:blockMap.get(b.blockId),
    type:b.type,typeVersion:b.typeVersion,baseRevision:b.baseRevision,confirmed:b.confirmed,draft:b.draft,
    originalOperation:b.operation,originalState:b.state
  }))),uncertain:data.uncertain,requiresReview:true};
  return freeze({report,idMap,confirmed:checked,recovery});
}
