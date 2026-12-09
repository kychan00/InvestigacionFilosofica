import test from "node:test";
import assert from "node:assert/strict";
import {createSyntheticReadingBibliography} from "../js/workspace/application/reading-bibliography.js";
import {listReadingExportSources,prepareReadingBibliographyExport as prepare,confirmReadingBibliographyExport as confirm} from "../js/workspace/application/reading-bibliography-export.js";
import {createLocalNotebookBlockDocument,createBlockDocument} from "../js/workspace/domain/block-document.js";
import {createNotebookProjection} from "../js/workspace/application/notebook-projection.js";
import {prepareNotebookCitation,confirmNotebookCitationBlock} from "../js/workspace/application/notebook-citation-capture.js";
import {newResearchNote} from "../js/research-notes-model.js";
import {normalizeWorkBibliography} from "../js/research-work-bibliography.js";
const uid="alice",scope={scopeKind:"project",projectId:"p"},identity={uid,scope,synthetic:true};
const work={id:"w",title:"Obra QA",type:"book",year:1900,publisher:"Editorial registrada",authors:[{name:"Autor QA",sourceName:"QA, Autor"}]};
const privateRecord={id:"w",...normalizeWorkBibliography({edition:{year:2020,publisher:"Editorial privada"},bibliography:{kind:"book",title:"Edición privada",authors:"QA, A."}})};
const snapshot=(patch={})=>({synthetic:true,uid,projectId:"p",library:[work],works:[work],notes:[],bibliographies:[privateRecord],...patch});
const bib=(patch={})=>createSyntheticReadingBibliography({uid,scope,snapshot:snapshot(patch)});
const selection=(origin="registered",id="w")=>({origin,ref:{kind:"workProject",...scope,id}});
const decisions=(r,include=true,acknowledgeWarnings=true)=>r.entries.map(e=>({key:e.key,include,acknowledgeWarnings}));
const done=(bibliography,review,patch={})=>confirm({bibliography,review,decisions:decisions(review),confirmed:true,...patch});
function historical({year=1980,missing=false}={}){
 const note={id:"n",...newResearchNote(work,{type:"quote",body:"  LITERAL PRIVADO QA λόγος  ",locator:{type:"page",value:"12"},edition:missing?{}:{year,publisher:"Editorial histórica"},bibliography:missing?{}:{kind:"book",title:"Edición histórica",authors:"QA, A."}})};
 const projection=createNotebookProjection({uid,scope,snapshot:snapshot({notes:[note]})});
 const review=prepareNotebookCitation({projection,noteRef:{kind:"note",...scope,id:"n"}});
 const model=createLocalNotebookBlockDocument({uid,scope,pageId:"a"});
 model.insertNotebookCitation({id:"c",descriptor:confirmNotebookCitationBlock({projection,review,confirmed:true}),identity});
 return model;
}
const historySelection={origin:"historicalCitation",pageId:"a",blockId:"c"};
test("registered and private editions require explicit selection and remain distinct",()=>{
 const bibliography=bib(),r=prepare({bibliography,selections:[selection(),selection("privateRecord")]});
 const result=done(bibliography,r),text=result.files[0].content;
 assert.match(text,/1900/);assert.match(text,/2020/);assert.equal(result.summary.included,2);
 assert.equal(JSON.parse(result.files[1].content).included.length,2);assert.ok(Object.isFrozen(result.files));
});
test("different identities are retained even when formatted text is identical",()=>{
 const bibliography=bib({works:[work,{...work,id:"w2"}]}),r=prepare({bibliography,selections:[selection(),selection("registered","w2")]});
 const result=done(bibliography,r);assert.equal(result.summary.included,2);assert.equal(result.files[0].content.trim().split("\n\n").length,2);
});
test("incomplete references require explicit exclusion, preserved in review manifest",()=>{
 const bibliography=bib({works:[work,{id:"unknown",title:"Sin metadatos QA"}]}),r=prepare({bibliography,selections:[selection(),selection("registered","unknown")]});
 assert.equal(r.entries[1].reference,null);assert.throws(()=>done(bibliography,r),{code:"INVALID"});
 const d=decisions(r);d[1].include=false;
 const result=done(bibliography,r,{decisions:d});assert.equal(result.summary.excluded,1);
 assert.equal(JSON.parse(result.files[1].content).excluded[0].reason,"incomplete");
});
test("unknown year remains unknown and warnings need acknowledgement",()=>{
 const incomplete={...privateRecord,edition:{...privateRecord.edition,year:null}};
 const bibliography=bib({bibliographies:[incomplete]}),r=prepare({bibliography,selections:[selection("privateRecord")]});
 assert.match(r.entries[0].reference,/s\. f\./);assert.throws(()=>done(bibliography,r,{decisions:decisions(r,true,false)}),{code:"INVALID"});
 assert.equal(done(bibliography,r).summary.withWarnings,1);
});
test("changed source or scope invalidates confirmation without modifying metadata",()=>{
 const bibliography=bib(),r=prepare({bibliography,selections:[selection("privateRecord")]});
 const changed=bib({bibliographies:[{...privateRecord,edition:{...privateRecord.edition,year:2021}}]});
 assert.throws(()=>done(changed,r),{code:"CONFLICT"});
 assert.throws(()=>done(bibliography,r,{confirmed:false}),{code:"INVALID"});
 assert.throws(()=>done({...bibliography,identity:{...identity,uid:"bob"}},r),{code:"CONFLICT"});
});
test("historical bibliography survives removal of the original work and never exports literal",()=>{
 const documents=[historical()],bibliography=bib({works:[],bibliographies:[]}),r=prepare({bibliography,documents,selections:[historySelection]});
 const result=done(bibliography,r,{documents});assert.match(result.files[0].content,/1980/);
 assert.doesNotMatch(result.files.map(f=>f.content).join(""),/LITERAL PRIVADO QA/);
 assert.equal(r.entries[0].metadata.consultedEdition.year,1980);
 assert.equal(documents[0].get("c").payload.literal,"  LITERAL PRIVADO QA λόγος  ");
});
test("historical capture without edition is not backfilled from current private or catalog data",()=>{
 const documents=[historical({missing:true})],bibliography=bib(),r=prepare({bibliography,documents,selections:[historySelection]});
 assert.equal(r.entries[0].reference,null);assert.throws(()=>done(bibliography,r,{documents}),{code:"INVALID"});
});
test("retired historical block or ordinary document cannot be used for export",()=>{
 const model=historical(),bibliography=bib(),r=prepare({bibliography,documents:[model],selections:[historySelection]});
 model.trash("c");assert.throws(()=>done(bibliography,r,{documents:[model]}),{code:"NOT_FOUND"});
 assert.throws(()=>prepare({bibliography,documents:[createBlockDocument({scope,pageId:"a"})],selections:[historySelection]}),{code:"READ_ONLY"});
});
test("duplicates, missing decisions, forged review and closed bibliography are rejected",()=>{
 const bibliography=bib(),s=selection();
 assert.throws(()=>prepare({bibliography,selections:[s,s]}),{code:"INVALID"});
 const r=prepare({bibliography,selections:[s]});
 assert.throws(()=>done(bibliography,r,{decisions:[]}),{code:"INVALID"});
 const forged=JSON.parse(JSON.stringify(r));forged.entries[0].reference="Inventada";
 assert.throws(()=>done(bibliography,forged),{code:"CONFLICT"});
 bibliography.close();assert.throws(()=>done(bibliography,r),{code:"SESSION_ENDED"});
});

test("inventory fences every document before reading historical candidates",()=>{
 const bibliography=bib(),valid=historical(),foreign=createLocalNotebookBlockDocument({uid:"bob",scope,pageId:"foreign"});
 let inspected=0;
 const observed={...valid,active(){inspected++;return valid.active();}};
 assert.throws(()=>listReadingExportSources({bibliography,documents:[observed,foreign]}),{code:"READ_ONLY"});
 assert.equal(inspected,0);
 assert.throws(()=>listReadingExportSources({bibliography,documents:[valid,valid]}),{code:"READ_ONLY"});
 assert.equal(listReadingExportSources({bibliography,documents:[valid]}).filter(i=>i.selection.origin==="historicalCitation").length,1);
});
test("same-title sources have distinct review keys and distinguishable inventory labels",()=>{
 const bibliography=bib({works:[work,{...work,id:"w2"}]});
 const items=listReadingExportSources({bibliography}).filter(i=>i.selection.origin==="registered");
 assert.deepEqual(items.map(i=>i.title),["Obra QA","Obra QA"]);
 assert.notEqual(items[0].key,items[1].key);assert.notEqual(items[0].displayTitle,items[1].displayTitle);
 bibliography.close();assert.throws(()=>listReadingExportSources({bibliography}),{code:"SESSION_ENDED"});
});

test("inventory enforces a cumulative candidate ceiling before scanning further pages",()=>{
 const bibliography=bib();let visits=0;
 // Synthetic models expose the same local contract; reuse a real validated
 // citation payload, but simulate many distinct historical page inventories.
 const sample=historical(),block=sample.get("c");
 const documents=Array.from({length:15},(_,i)=>({
  ...sample,pageId:"page-"+i,active(){visits++;return Array.from({length:500},(_,j)=>({...block,id:"c-"+j}));}
 }));
 assert.throws(()=>listReadingExportSources({bibliography,documents}),{code:"LIMIT"});
 assert.ok(visits<documents.length);
});
test("confirmation rejects oversized decision envelopes before reading sources",()=>{
 const bibliography=bib(),r=prepare({bibliography,selections:[selection()]});
 const oversized=Array.from({length:501},()=>decisions(r)[0]);
 assert.throws(()=>done(bibliography,r,{decisions:oversized}),{code:"INVALID"});
});

test("writing export groups identical dated historical editions but preserves every selected citation",()=>{
 const documents=[historical()];
 const first=documents[0].get("c");
 // Same captured edition and source, distinct historical block and locator.
 const descriptor={type:"citationRef",typeVersion:2,payload:{...first.payload,locator:{kind:"page",value:"19"}}};
 const duplicate=createLocalNotebookBlockDocument({uid,scope,pageId:"b",initial:[{...first,id:"c2",pageId:"b",payload:descriptor.payload}]});
 documents.push(duplicate);
 const bibliography=bib(),selections=[historySelection,{origin:"historicalCitation",pageId:"b",blockId:"c2"}];
 const review=prepare({bibliography,documents,selections});
 const result=done(bibliography,review,{documents,groupIdenticalEditions:true}),manifest=JSON.parse(result.files[1].content);
 assert.equal(result.summary.included,2);assert.equal(result.summary.references,1);assert.equal(result.summary.grouped,1);
 assert.equal(manifest.included.length,2);assert.equal(manifest.editionGroups[0].sourceKeys.length,2);
 assert.equal(result.files[0].content.trim().split("\n\n").length,1);
 assert.equal(documents[0].get("c").payload.locator.value,"12");assert.equal(duplicate.get("c2").payload.locator.value,"19");
 assert.equal(done(bibliography,review,{documents}).summary.included,2);
});
test("writing export never groups distinct editions or registered provenance with historical capture",()=>{
 const a=historical({year:1980}),b=historical({year:1990}),second=b.get("c");
 const documents=[a,createLocalNotebookBlockDocument({uid,scope,pageId:"b",initial:[{...second,id:"c2",pageId:"b"}]})];
 const bibliography=bib(),selections=[historySelection,{origin:"historicalCitation",pageId:"b",blockId:"c2"},selection()];
 const review=prepare({bibliography,documents,selections}),result=done(bibliography,review,{documents,groupIdenticalEditions:true});
 assert.equal(result.summary.references,3);assert.equal(result.summary.grouped,0);
 assert.equal(JSON.parse(result.files[1].content).editionGroups.length,3);
});
test("unknown date and distinct work identity never imply an identical edition",()=>{
 const a=historical(),first=a.get("c");
 const row=(id,pageId,payload)=>createLocalNotebookBlockDocument({uid,scope,pageId,initial:[{...first,id,pageId,payload}]});
 const noYear={...first.payload,consultedEdition:{...first.payload.consultedEdition,year:null}};
 const other={...first.payload,sourceRef:{...first.payload.sourceRef,id:"other"},sourceSnapshot:{...first.payload.sourceSnapshot,workId:"other"}};
 const documents=[a,row("c2","b",noYear),row("c3","d",noYear),row("c4","e",other)];
 const bibliography=bib(),selections=documents.map(d=>({origin:"historicalCitation",pageId:d.pageId,blockId:d.active()[0].id}));
 const review=prepare({bibliography,documents,selections}),result=done(bibliography,review,{documents,groupIdenticalEditions:true});
 assert.equal(result.summary.references,4);assert.equal(result.summary.grouped,0);
});
