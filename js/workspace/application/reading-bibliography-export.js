import {validBlockId,validateScope,isNotebookCitationBlock,validatePayload} from "../domain/block-schema.js";
import {equalRepositoryPayload as equal,repositoryFail as fail} from "./workspace-repository-contract.js";
import {formatApa} from "../../research-citations-apa.js";
import {buildReadingExchangeFiles,readingExchangeWarnings} from "./reading-bibliography-formats.js";

// 06A.4a: explicitly selected bibliographic sources, local synthetic scope.
// No I/O, clipboard, storage or remote authorization. The review is not a
// claim that a registered or private edition has actually been consulted.
const MAX_SELECTION=500,MAX_INVENTORY=6000,MAX_BYTES=8*1024*1024;
const plain=v=>v!==null&&typeof v==="object"&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const shape=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const size=v=>new TextEncoder().encode(typeof v==="string"?v:JSON.stringify(v)).length;
const invalid=()=>fail("INVALID","Selección bibliográfica incompatible.");
function bounded(v){if(size(v)>MAX_BYTES)fail("LIMIT","Revisión bibliográfica supera el presupuesto local.");return freeze(v);}
// Account before appending, not after building a potentially huge array.
function collector(maxCount,initialBytes=2){
 const values=[];let bytes=initialBytes;
 return {values,add(value){
  if(values.length>=maxCount||bytes+size(value)+1>MAX_BYTES)fail("LIMIT","Revisión bibliográfica supera el presupuesto local.");
  bytes+=size(value)+1;values.push(value);
 }};
}
function selectedIdentity(s){
 if(!plain(s))invalid();
 if(["registered","privateRecord"].includes(s.origin)&&shape(s,["origin","ref"])){
  const r=s.ref;
  if(!shape(r,["kind","scopeKind","projectId","id"])||r.kind!=="workProject"||r.scopeKind!=="project"||!validBlockId(r.projectId)||!validBlockId(r.id))invalid();
  return JSON.stringify([s.origin,r.projectId,r.id]);
 }
 if(s.origin==="historicalCitation"&&shape(s,["origin","pageId","blockId"])&&validBlockId(s.pageId)&&validBlockId(s.blockId))
  return JSON.stringify([s.origin,s.pageId,s.blockId]);
 invalid();
}
function historicalPreview(c){
 const edition=c.consultedEdition??{},bibliography=c.bibliography??{};
 // Do not borrow year, DOI, author, journal or publisher from the
 // registered source snapshot when the historical edition is incomplete.
 const apa=formatApa({type:"reflection",source:{},edition,bibliography});
 const warnings=[...apa.warnings];
 if(!Object.values(edition).some(v=>v!==null&&v!==""))warnings.push("La captura no especifica la edición consultada.");
 if(!Object.hasOwn(c,"noteRevision"))warnings.push("La captura no registra revisión numérica de la nota.");
 const doi=bibliography.doi??"";
 const contradictory=Boolean(bibliography.noAuthor&&bibliography.authors)||
  Boolean(doi&&!/^10\.\d{4,9}\/\S+$/i.test(doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,"")));
 if(contradictory)warnings.push("Metadatos históricos contradictorios o DOI incompatible.");
 return {reference:apa.referenceReady&&!contradictory?apa.reference:null,warnings};
}
function entry(selection,key,title,metadata,reference,warnings){
 // A reference is one plain-text paragraph, not executable HTML or a
 // sequence of entries injected by control characters in source fields.
 const unsafe=typeof reference==="string"&&/[\u0000-\u001f\u007f]/u.test(reference);
 return {key,selection,title,metadata,reference:unsafe?null:reference,
  warnings:[...warnings,...(unsafe?["La referencia contiene caracteres de control."]:[]),...readingExchangeWarnings(metadata)]};
}
// Scope fence shared by inventory and confirmation.
function context(bibliography,documents){
 const identity=bibliography?.identity;
 if(identity?.synthetic!==true||identity.scope?.scopeKind!=="project"||typeof identity.uid!=="string"||typeof bibliography.get!=="function"||typeof bibliography.list!=="function"||typeof bibliography.issues!=="function")fail("READ_ONLY","Bibliografía sintética requerida.");
 validateScope(identity.scope);
 if(!Array.isArray(documents)||documents.length>MAX_SELECTION)invalid();
 const pages=new Map();
 for(const model of documents){
  if(!validBlockId(model?.pageId)||pages.has(model.pageId)||!equal(model.scope,identity.scope)||
     model.acceptsLocalNotebookIdentity?.(identity)!==true||typeof model.get!=="function"||typeof model.active!=="function")fail("READ_ONLY","Documento histórico fuera del contexto local.");
  pages.set(model.pageId,model);
 }
 bibliography.issues();
 return {identity,pages};
}
export function listReadingExportSources({bibliography,documents=[]}){
 const {pages}=context(bibliography,documents);
 const inventory=collector(MAX_INVENTORY),items=inventory.values;
 for(const row of bibliography.list()){
  inventory.add({selection:{origin:"registered",ref:row.ref},title:row.title});
  if(row.privateStatus!=="absent")inventory.add({selection:{origin:"privateRecord",ref:row.ref},title:row.title});
 }
 for(const model of pages.values())for(const block of model.active())if(isNotebookCitationBlock(block))
  inventory.add({selection:{origin:"historicalCitation",pageId:model.pageId,blockId:block.id},title:block.payload.bibliography?.title||block.payload.sourceSnapshot.title});
 const counts=new Map(),ordinals=new Map();
 const label=i=>JSON.stringify([i.selection.origin,i.title]);
 for(const item of items)counts.set(label(item),(counts.get(label(item))??0)+1);
 const labeled=collector(MAX_INVENTORY);
 for(const item of items){
  const k=label(item),n=(ordinals.get(k)??0)+1;ordinals.set(k,n);
  labeled.add({...item,key:selectedIdentity(item.selection),displayTitle:counts.get(k)>1?item.title+" · Fuente "+n+" de "+counts.get(k):item.title});
 }
 return bounded(labeled.values);
}
export function prepareReadingBibliographyExport({bibliography,documents=[],selections}){
 const {identity,pages}=context(bibliography,documents);
 if(!Array.isArray(selections)||!selections.length||selections.length>MAX_SELECTION)invalid();
 const seen=new Set(),reviewEntries=collector(MAX_SELECTION,512+size(identity)),entries=reviewEntries.values;
 for(const input of selections){
  const key=selectedIdentity(input);
  if(seen.has(key))invalid();seen.add(key);
  const selection=JSON.parse(JSON.stringify(input));
  if(selection.origin==="historicalCitation"){
   const block=pages.get(selection.pageId)?.get(selection.blockId);
   if(!block||block.status!=="active")fail("NOT_FOUND","Captura histórica no disponible.");
   if(!isNotebookCitationBlock(block))fail("READ_ONLY","Solo capturas históricas V2 en este corte.");
   const c=validatePayload(block.type,block.typeVersion,block.payload,identity.scope);
   const preview=historicalPreview(c);
   // Keep bibliographic provenance but never export the literal of a note
   // or its locator in a bibliography-only file.
   const metadata={sourceRef:c.sourceRef,noteRef:c.noteRef,noteRevision:c.noteRevision??null,blockRevision:block.revision,sourceSnapshot:c.sourceSnapshot,consultedEdition:c.consultedEdition,bibliography:c.bibliography};
   reviewEntries.add(entry(selection,key,c.bibliography?.title||c.sourceSnapshot.title,metadata,preview.reference,preview.warnings));
  }else{
   const row=bibliography.get(selection.ref),record=row[selection.origin];
   if(!record)reviewEntries.add(entry(selection,key,row.title,{availability:selection.origin==="privateRecord"?row.privateStatus:"unavailable"},null,["La ficha seleccionada no está disponible o es incompatible."]));
   else reviewEntries.add(entry(selection,key,row.title,{fields:record.fields,consultation:row.consultation,...(record.source?{source:record.source}:{})},record.apa.referenceReady?record.apa.reference:null,record.apa.warnings));
  }
 }
 return bounded({schemaVersion:1,kind:"readingBibliographyReview",identity:JSON.parse(JSON.stringify(identity)),entries});
}
export function confirmReadingBibliographyExport({bibliography,documents=[],review,decisions,confirmed,groupIdenticalEditions=false}){
 if(typeof groupIdenticalEditions!=="boolean")invalid();
 if(confirmed!==true||review?.kind!=="readingBibliographyReview"||!Array.isArray(review.entries)||review.entries.length>MAX_SELECTION||!Array.isArray(decisions)||decisions.length>MAX_SELECTION)invalid();
 if(!equal(review.identity,bibliography?.identity))fail("CONFLICT","El ámbito de revisión cambió.");
 const fresh=prepareReadingBibliographyExport({bibliography,documents,selections:review.entries.map(e=>e.selection)});
 if(!equal(review,fresh))fail("CONFLICT","La bibliografía cambió; revise nuevamente las referencias.");
 if(decisions.length!==fresh.entries.length)invalid();
 const byKey=new Map();
 for(const d of decisions){
  if(!shape(d,["key","include","acknowledgeWarnings"])||typeof d.key!=="string"||typeof d.include!=="boolean"||typeof d.acknowledgeWarnings!=="boolean"||byKey.has(d.key))invalid();
  byKey.set(d.key,d);
 }
 const included=[],excluded=[];
 for(const e of fresh.entries){
  const d=byKey.get(e.key);if(!d)invalid();
  if(!d.include){excluded.push({...e,reason:e.reference===null?"incomplete":"explicitExclusion"});continue;}
  if(e.reference===null)fail("INVALID","Una referencia incompleta debe excluirse explícitamente.");
  if(e.warnings.length&&!d.acknowledgeWarnings)fail("INVALID","Revise las advertencias antes de incluir la referencia.");
  included.push(e);
 }
 if(!included.length)fail("INVALID","Seleccione al menos una referencia exportable.");
 // Keep distinct selected identities even when formatted references match.
 // A conservative text ordering is not a complete APA collation engine.
 included.sort((a,b)=>a.reference.localeCompare(b.reference,"es")||a.key.localeCompare(b.key,"en"));
 const groups=[];
 for(const entry of included){
  const m=entry.metadata;
  // Only identical, dated historical edition declarations for the same
  // typed work can be grouped. Distinct provenance or unknown editions
  // remain separate; this is not a proof of bibliographic equivalence.
  const eligible=groupIdenticalEditions&&entry.selection.origin==="historicalCitation"&&Number.isInteger(m.consultedEdition?.year)&&m.bibliography?.title;
  const match=eligible?groups.find(g=>g.eligible&&equal(g.first.metadata.sourceRef,m.sourceRef)&&equal(g.first.metadata.consultedEdition,m.consultedEdition)&&equal(g.first.metadata.bibliography,m.bibliography)&&g.first.reference===entry.reference):null;
  if(match)match.keys.push(entry.key);else groups.push({first:entry,eligible:!!eligible,keys:[entry.key]});
 }
 const output=groups.map(g=>g.first);
 const manifest={schemaVersion:1,kind:"readingBibliographyExport",format:"apaPlainText",synthetic:true,included,excluded,...(groupIdenticalEditions?{editionGroups:groups.map(g=>({representative:g.first.key,sourceKeys:g.keys}))}:{})};
 const files=[{path:"bibliografia-apa.txt",mediaType:"text/plain",content:output.map(e=>e.reference).join("\n\n")+"\n"},
  {path:"revision-bibliografica.json",mediaType:"application/json",content:JSON.stringify(manifest,null,2)+"\n"},...buildReadingExchangeFiles(output)];
 if(files.reduce((n,f)=>n+size(f.content),0)>MAX_BYTES)fail("LIMIT","Exportación bibliográfica supera el presupuesto local.");
 return freeze({files,summary:{included:included.length,excluded:excluded.length,withWarnings:included.filter(e=>e.warnings.length).length,...(groupIdenticalEditions?{references:output.length,grouped:included.length-output.length}:{})}});
}
