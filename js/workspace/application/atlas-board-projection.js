import {buildNoteAtlas,normalizeRelation,MAX_LINKS_PER_NOTE} from "../../research-notes-atlas-model.js";
import {layoutBoard,boardPosition,boardExtent} from "../../research-notes-board-model.js";
import {validateScope,validBlockId} from "../domain/block-schema.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

// Local fixture only. The noteLinks map is the fixture's canonical link
// collection, not a second persisted graph. Academic links are never copied
// into it. No Firebase, public Atlas, or runtime activation.
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
export const atlasNodeKey=ref=>JSON.stringify([ref.kind,ref.scopeKind,ref.projectId??null,ref.id]);
const linkKey=(origin,id,from)=>JSON.stringify([origin,from?atlasNodeKey(from):null,id]);

export function createSyntheticAtlasBoard({uid,scope,snapshot,readProjection,concepts,arguments:argumentRegister,restoreRevision=null}){
 let owner;try{owner=Object.freeze({...validateScope(scope)});}catch{fail("INVALID","Ámbito gráfico incompatible.");}
 const identity=Object.freeze({uid,scope:owner,synthetic:true});
 if(owner.scopeKind!=="project"||!validBlockId(uid)||typeof readProjection!=="function"||
  snapshot?.synthetic!==true||snapshot.uid!==uid||snapshot.projectId!==owner.projectId||
  !equal(concepts?.identity,identity)||!equal(argumentRegister?.identity,identity))fail("READ_ONLY","Proyecto sintético requerido.");
 const projection=readProjection();
 if(!equal(projection?.identity,identity))fail("READ_ONLY","Cuaderno de otro propietario o proyecto.");
 const ref=(kind,id)=>({kind,...owner,id});
 let closed=false,revision=0;
 if(restoreRevision!==null){if(!Number.isSafeInteger(restoreRevision)||restoreRevision<0)fail("INVALID","Revisión gráfica incompatible.");revision=restoreRevision;}
 function guard(){
  if(closed)fail("SESSION_ENDED","Atlas local cerrado.");
  const current=readProjection();
  if(!equal(current?.identity,identity))fail("READ_ONLY","Cuaderno de otro propietario o proyecto.");
  // Legacy flags/coordinates belong to this exact fixture snapshot. A new
  // notebook projection must be mounted together with its own legacy data.
  if(current!==projection)fail("CONFLICT","Renueve la proyección gráfica junto con el cuaderno.");
  concepts.list("concept");argumentRegister.list("position");
 }
 guard();
 if(!Array.isArray(snapshot.notes)||!Array.isArray(snapshot.noteLinks)||!(snapshot.noteBoards instanceof Map))fail("INVALID","Colecciones gráficas incompatibles.");
 const notes=[],byId=new Map(),links=new Map(),saved=new Map();
 for(const raw of snapshot.notes){
  const item=projection.resolve(ref("note",raw?.id));
  if(!item||byId.has(raw.id)||item.body!==raw.body||item.title!==(raw.title??null)||!equal(item.source.metadata,raw.source))
   fail("INVALID","Nota gráfica incompatible con el cuaderno.");
  if(raw.tags!==undefined&&(!Array.isArray(raw.tags)||raw.tags.length>30||raw.tags.some(t=>typeof t!=="string"||t.length>80))||
     raw.includeInAtlas!==undefined&&typeof raw.includeInAtlas!=="boolean")fail("INVALID","Metadatos gráficos incompatibles.");
  const note=freeze({id:item.id,type:item.type,title:item.title,body:item.body,source:item.source.metadata,locator:item.locator,tags:[...(raw.tags??[])],includeInAtlas:raw.includeInAtlas!==false});
  byId.set(note.id,note);notes.push(note);
 }
 if(projection.entries("noteRef").length!==notes.length)fail("INVALID","Colección de notas incompleta.");
 function normalized(input){
  let link;try{link=normalizeRelation(input);}catch{fail("INVALID","Relación de notas incompatible.");}
  if(!byId.has(link.fromId)||!byId.has(link.toId))fail("NOT_FOUND","Anotación no disponible.");
  return link;
 }
 function withinDegree(link){
  for(const id of [link.fromId,link.toId]){
   const count=[...links.values()].filter(l=>l.id!==link.id&&(l.fromId===id||l.toId===id)).length;
   if(count>=MAX_LINKS_PER_NOTE)fail("LIMIT","Límite de relaciones por nota.");
  }
 }
 for(const input of snapshot.noteLinks){
  const link=normalized(input);
  if(input.id!==link.id||links.has(link.id))fail("INVALID","Identidad de relación incompatible.");
  withinDegree(link);
  if(restoreRevision!==null&&input.origin==="suggested"){
   const s=input.suggestion;if(link.type!=="affinity"||!s||Object.keys(s).length!==2||typeof s.score!=="number"||!Number.isFinite(s.score)||s.score<0||s.score>1||!Array.isArray(s.terms)||s.terms.length<2||s.terms.length>4||s.terms.some(t=>typeof t!=="string"))fail("INVALID","Procedencia de afinidad incompatible.");
   links.set(link.id,freeze({...link,origin:"suggested",suggestion:{score:s.score,terms:[...s.terms]}}));
  }else links.set(link.id,freeze({...link,origin:"manual"}));
 }
 for(const [id,p] of snapshot.noteBoards){
  if(!byId.has(id))fail("NOT_FOUND","Posición sin anotación.");
  try{saved.set(id,boardPosition(p));}catch{fail("INVALID","Posición incompatible.");}
 }
 function legacyAtlas(){return buildNoteAtlas(notes,[...links.values()]);}
 function checkRevision(expected){guard();if(!Number.isSafeInteger(expected)||expected!==revision)fail("CONFLICT","La proyección gráfica cambió.");}
 function add(link,origin,suggestion=null){
  if(links.has(link.id))fail("CONFLICT","La pareja ya tiene una relación explícita.");
  if([link.fromId,link.toId].some(id=>!byId.get(id).includeInAtlas))fail("INVALID","Nota excluida del Atlas.");
  withinDegree(link);links.set(link.id,freeze({...link,origin,...(suggestion?{suggestion:{score:suggestion.score,terms:[...suggestion.terms]}}:{})}));revision++;
 }
 function acceptSuggestion({expectedRevision,id}){
  checkRevision(expectedRevision);
  const suggestion=legacyAtlas().suggested.find(l=>l.id===id);
  if(!suggestion)fail("NOT_FOUND","Afinidad sugerida no vigente.");
  // Only affinity can be accepted from lexical similarity. Never promote
  // it into influence, foundation, agreement, or historical evidence.
  add(normalized({...suggestion,type:"affinity",description:""}),"suggested",suggestion);
 }
 function connectNotes({expectedRevision,fromId,toId,type,description=""}){
  checkRevision(expectedRevision);
  add(normalized({fromId,toId,type,description}),"manual");
 }
 function moveNote({expectedRevision,id,position}){
  checkRevision(expectedRevision);
  if(!byId.has(id))fail("NOT_FOUND","Anotación no disponible.");
  let p;try{p=boardPosition(position);}catch{fail("INVALID","Posición incompatible.");}
  if(equal(saved.get(id),p))return;
  saved.set(id,p);revision++;
 }
 function evidence(refs){return refs.map(ref=>({ref,status:projection.resolve(ref)?"available":"unavailable"}));}
 function legacyEdge(l){
  return {key:linkKey("note",l.id),id:l.id,from:ref("note",l.fromId),to:ref("note",l.toId),
   vocabulary:"legacy",legacyType:l.type,direction:"undirected",origin:l.origin,status:"accepted",description:l.description,evidenceRefs:[],...(l.suggestion?{suggestion:l.suggestion}:{})};
 }
 function view(projectObservation){
  guard();
  const legacy=legacyAtlas(),academic=[],workRefs=[];
  for(const kind of ["concept","problem"])for(const row of concepts.list(kind)){
   const detail=concepts.describe(kind,row.id,projectObservation);
   academic.push({ref:ref(kind,row.id),title:kind==="concept"?row.data.label:detail.formulation,revision:row.revision});
   if(kind==="concept")for(const d of row.data.definitions)if(d.sourceRef)workRefs.push(d.sourceRef);
  }
  for(const kind of ["position","argument"])for(const row of argumentRegister.list(kind)){
   academic.push({ref:ref(kind,row.id),title:row.data.statement,revision:row.revision,...(kind==="argument"?{argumentKind:row.data.kind}:{})});
   workRefs.push(...row.data.evidenceRefs);
  }
  const directed=argumentRegister.relations().map(l=>{
   workRefs.push(...l.evidenceRefs);
   return {...l,key:linkKey("argument",l.id,l.from),vocabulary:"academic",evidence:evidence(l.evidenceRefs)};
  });
  function nodesFor(selected){
   const nodes=new Map();
   const insert=n=>nodes.set(atlasNodeKey(n.ref),n);
   for(const n of selected)insert({ref:ref("note",n.id),title:n.title?.trim()||n.source.title});
   academic.forEach(insert);
   for(const r of [...workRefs,...selected.map(n=>ref("workProject",n.source.workId))]){
    if(!["workProject","workLibrary"].includes(r.kind))continue;
    const item=projection.resolve(r);if(item)insert({ref:item.ref,title:item.title});
   }
   return [...nodes.values()];
  }
  const manual=[...links.values()].map(legacyEdge);
  const suggested=legacy.suggested.map(l=>({key:linkKey("note",l.id),id:l.id,from:ref("note",l.fromId),to:ref("note",l.toId),
   vocabulary:"legacy",legacyType:"affinity",direction:"undirected",origin:"suggested",status:"suggested",score:l.score,terms:l.terms,evidenceRefs:[]}));
  const atlasNodes=nodesFor(legacy.notes),boardNodes=nodesFor(notes);
  const visible=new Set(atlasNodes.map(n=>atlasNodeKey(n.ref)));
  const atlasEdges=[...manual,...directed,...suggested].filter(l=>visible.has(atlasNodeKey(l.from))&&visible.has(atlasNodeKey(l.to)));
  // Preserve the existing note layout exactly; place additional typed
  // academic/work cards around those positions with the same world model.
  const notePositions=layoutBoard(notes,saved),typedSaved=new Map();
  for(const [id,p] of notePositions)typedSaved.set(atlasNodeKey(ref("note",id)),p);
  const positions=layoutBoard(boardNodes.map(n=>({id:atlasNodeKey(n.ref)})),typedSaved);
  return freeze({identity,revision,atlas:{nodes:atlasNodes,edges:atlasEdges,legacy},
   board:{nodes:boardNodes,edges:[...manual,...directed],positions:[...positions].map(([key,position])=>({key,position})),extent:boardExtent(positions)}});
 }
 function exportState(){guard();return freeze({revision,noteLinks:[...links.values()].map(l=>({...l})),noteBoards:[...saved].map(([id,position])=>({id,position:{...position}}))});}
 return Object.freeze({identity,view,exportState,acceptSuggestion,connectNotes,moveNote,close(){closed=true;notes.length=0;byId.clear();links.clear();saved.clear();}});
}
