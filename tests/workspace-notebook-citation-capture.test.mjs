import test from "node:test";
import assert from "node:assert/strict";
import {newResearchNote} from "../js/research-notes-model.js";
import {createNotebookProjection} from "../js/workspace/application/notebook-projection.js";
import {prepareNotebookCitation,confirmNotebookCitation,readNotebookCitationCapture,confirmNotebookCitationBlock} from "../js/workspace/application/notebook-citation-capture.js";
import {validatePayload,isKnownBlock,isNotebookCitationBlock} from "../js/workspace/domain/block-schema.js";
import {createBlockDocument,createLocalNotebookBlockDocument} from "../js/workspace/domain/block-document.js";
import {createRichEditorController} from "../js/workspace/application/rich-editor-controller.js";
import {clipboardReferenceText} from "../js/workspace/application/clipboard-policy.js";
import {createRichProjection} from "../js/workspace/application/rich-editor-projection.js";
import {decodeBlockRecord,encodeBlockRecord} from "../js/workspace/application/firestore-record-codec.js";
import {createMemoryWorkspaceRepository} from "../js/workspace/application/memory-workspace-repository.js";
import {encodeWorkspaceBackup,decodeWorkspaceBackup} from "../js/workspace/application/workspace-backup.js";
import {exportWorkspaceMarkdown} from "../js/workspace/application/workspace-markdown.js";
import {planWorkspaceImport} from "../js/workspace/application/workspace-import.js";
const scope={scopeKind:"project",projectId:"p"},ref={kind:"note",...scope,id:"n"};
const work={id:"w",title:"Obra ficticia",authors:[{name:"Nombre ficticio",sourceName:"Ficticio, Nombre"}],year:1900,type:"book",publisher:"Editorial original",doi:"10.1234/original"};
const literal="  λόγος — texto ficticio.\n  ";
const note=()=>({id:"n",...newResearchNote(work,{type:"quote",body:literal,locator:{type:"page",value:"12–13"},edition:{label:"Segunda edición",year:2020,originalYear:1900,translator:"Traductor ficticio",publisher:"Editorial consultada",url:"https://example.org/edition"},bibliography:{kind:"book",title:"Título consultado",authors:"Ficticio, N.",publisher:"Editorial consultada"}})});
const project=(n=note(),extra={})=>{const snapshot={synthetic:true,uid:"alice",projectId:"p",library:[work],works:[work],notes:[n],...extra};return createNotebookProjection({uid:snapshot.uid,scope,snapshot});};
const review=(projection=project())=>prepareNotebookCitation({projection,noteRef:ref});
const confirm=(projection,r,confirmed=true)=>confirmNotebookCitation({projection,review:r,confirmed});
test("exact capture preserves all consulted edition and source fields without inventing revision",()=>{
 const r=review(),c=r.capture;
 assert.equal(c.literal,literal);assert.deepEqual(c.locator,{kind:"page",value:"12–13"});
 assert.equal(c.consultedEdition.translator,"Traductor ficticio");assert.equal(c.consultedEdition.originalYear,1900);assert.equal(c.consultedEdition.url,"https://example.org/edition");
 assert.equal(c.sourceSnapshot.doi,"10.1234/original");assert.equal(c.bibliography.title,"Título consultado");
 assert.equal(Object.hasOwn(c,"noteRevision"),false);assert.ok(Object.isFrozen(c.consultedEdition));
 assert.match(r.preview.reference,/Traductor ficticio/);assert.doesNotMatch(r.preview.reference,/10\.1234\/original/);
 assert.ok(r.preview.warnings.some(w=>w.includes("revisión numérica")));
});
test("JSON round trip preserves the independent capture contract",()=>{
 const c=review().capture;assert.deepEqual(readNotebookCitationCapture(JSON.parse(JSON.stringify(c)),scope),c);
});
test("explicit confirmation against refreshed evidence yields immutable historical capture",()=>{
 const r=review();assert.throws(()=>confirm(project(),r,false),{code:"INVALID"});
 const c=confirm(project(),r);const edited=note();edited.body="Otra versión";
 assert.equal(c.literal,literal);assert.equal(review(project(edited)).capture.literal,"Otra versión");
});
test("any change to literal, edition, locator or bibliography invalidates reviewed capture",()=>{
 const r=review();
 for(const change of [n=>n.body="cambio",n=>n.edition.translator="Otro",n=>n.locator.value="14",n=>n.bibliography.title="Otro título",n=>n.revision=2]){
  const n=note();change(n);assert.throws(()=>confirm(project(n),r),{code:"CONFLICT"});
 }
});
test("removed source does not erase citation; availability change requires review",()=>{
 const r=review(),p=project(note(),{works:[]});
 assert.throws(()=>confirm(p,r),{code:"CONFLICT"});
 const updated=review(p);assert.equal(updated.sourceAvailable,false);assert.equal(updated.capture.literal,literal);
 assert.equal(confirm(p,updated).sourceRef.id,"w");
});
test("no source substitution or cross-account confirmation",()=>{
 const r=review();assert.throws(()=>confirm(project(note(),{uid:"bob"}),r),{code:"CONFLICT"});
 assert.throws(()=>readNotebookCitationCapture({...r.capture,sourceRef:{...r.capture.sourceRef,id:"other"}},scope));
 assert.throws(()=>readNotebookCitationCapture(r.capture,{scopeKind:"project",projectId:"q"}));
});
test("missing edition is explicit, not fabricated from source",()=>{
 const n=note();delete n.edition;const r=review(project(n));
 assert.equal(r.capture.consultedEdition,null);assert.ok(r.preview.warnings.some(w=>w.includes("Edición consultada no especificada")));
});
test("revision only when genuinely present; removed note cannot be confirmed",()=>{
 const n=note();n.revision=3;assert.equal(review(project(n)).capture.noteRevision,3);
 assert.throws(()=>confirm(project(note(),{notes:[]}),review()),{code:"NOT_FOUND"});
});
test("unsupported metadata and unsafe links fail closed, no silent downgrade",()=>{
 const n=note();n.edition.extra="unknown";assert.throws(()=>review(project(n)),{code:"INVALID"});
 const m=note();m.edition.url="javascript:alert(1)";assert.throws(()=>review(project(m)),{code:"INVALID"});
});
test("oversized UTF-8 capture fails instead of trimming literal",()=>{
 const n=note();n.body="λ".repeat(20000);assert.throws(()=>review(project(n)),{code:"LIMIT"});
});

const v2=()=>confirmNotebookCitationBlock({projection:project(),review:review(),confirmed:true});
const record=()=>({id:"c",pageId:"a",rank:1024,revision:1,schemaVersion:1,status:"active",...v2()});
const legacy={literal:"Cita anterior",sourceRef:{kind:"workProject",...scope,id:"w"},edition:{title:"Edición anterior"},locator:{kind:"page",value:"1"}};
test("v1 remains supported; v2 validates but deliberately remains outside writable runtime",()=>{
 assert.equal(isKnownBlock({type:"citationRef",typeVersion:1}),true);
 assert.equal(validatePayload("citationRef",1,legacy,scope).literal,"Cita anterior");
 const c=record();assert.equal(isNotebookCitationBlock(c),true);assert.equal(isKnownBlock(c),false);
 assert.equal(validatePayload(c.type,c.typeVersion,c.payload,scope).literal,literal);
 assert.throws(()=>validatePayload("citationRef",1,c.payload,scope));
 assert.throws(()=>validatePayload("citationRef",2,legacy,scope));
});
test("canonical local model preserves v2 evidence read-only, forbids mutation",()=>{
 const c=record(),model=createBlockDocument({scope,pageId:"a",initial:[c]});
 assert.equal(model.readOnly,true);assert.equal(model.get("c").payload.consultedEdition.translator,"Traductor ficticio");
 assert.throws(()=>model.update("c",c.payload));assert.throws(()=>model.duplicate("c","d"));
 assert.throws(()=>createBlockDocument({scope,pageId:"a",initial:[{...c,payload:{...c.payload,literal:""}}]}));
});
test("codec recognizes v2 evidence on read but cannot serialize a write",()=>{
 const c=record(),{id,...data}=c,t={seconds:10,nanoseconds:0};
 const decoded=decodeBlockRecord(id,{...data,lastOperationId:null,lastOperationKind:null,createdAt:t,updatedAt:t},scope);
 assert.equal(decoded.readOnly,true);assert.equal(decoded.record.payload.literal,literal);
 assert.throws(()=>encodeBlockRecord(decoded.record,decoded.metadata,scope),{code:"READ_ONLY"});
});
function backup(){
 const page={id:"a",title:"Página ficticia",parentPageId:null,rank:1024,revision:1,status:"active"};
 const repo=createMemoryWorkspaceRepository({synthetic:true,roots:[{uid:"alice",scope,status:"active",workspaceVersion:1,pages:[page],blocks:[record()]}],clock:()=>10});
 return encodeWorkspaceBackup({scope,confirmed:repo.connect({uid:"alice",emailVerified:true},scope).readBackup()});
}
test("JSON backup round-trip retains v2 complete evidence and blocks restore until supported",()=>{
 const text=backup(),b=decodeWorkspaceBackup(text);
 assert.equal(b.summary.restorable,false);assert.deepEqual(b.summary.unknownBlockIds,["c"]);
 assert.deepEqual(b.data.confirmed.documents[0].blocks[0].payload,record().payload);
 assert.throws(()=>planWorkspaceImport({text,targetScope:{scopeKind:"project",projectId:"q"},allocateId:()=>"new"}),{code:"UNSUPPORTED"});
});
test("Markdown presents full consulted edition without source-year substitution",()=>{
 const b=exportWorkspaceMarkdown(backup()),m=b.files.find(f=>f.path==="page-0001.md").content;
 for(const t of ["λόγος","Traductor ficticio","Segunda edición","2020","1900","Editorial consultada","No registrada","solo lectura"])assert.ok(m.includes(t),t);
 assert.ok(b.report.warnings.includes("citation:v2-read-only"));
});

const paragraph={id:"p1",pageId:"a",rank:1024,revision:1,schemaVersion:1,status:"active",type:"paragraph",typeVersion:1,payload:{content:[{text:"Antes"}]}};
const oldCitation={...paragraph,id:"old",rank:2048,type:"citationRef",payload:legacy};
const local=(uid="alice")=>createLocalNotebookBlockDocument({uid,scope,pageId:"a",initial:[paragraph,oldCitation]});
const controller=model=>{let n=0;return createRichEditorController({model,allocateId:()=>"new"+(++n)});};
const intent=(extra={})=>({kind:"notebookCitation",projection:project(),review:review(),confirmed:true,beforeId:"old",...extra});
test("explicit local insertion preserves V2 and legacy V1 in the same rich document",()=>{
 const model=local(),ctl=controller(model),{result,json}=ctl.command(intent());
 assert.equal(result.typeVersion,2);assert.equal(result.payload.literal,literal);assert.equal(model.readOnly,false);
 assert.deepEqual(json.content.map(n=>n.attrs.blockId),["p1","new1","old"]);
 assert.deepEqual(json.content[1],{type:"citationRef",attrs:{blockId:"new1"}});
 assert.equal(model.get("old").typeVersion,1);assert.equal(isKnownBlock(result),false);
});
test("local insertion requires opt-in, confirmation, unchanged review and bound account",()=>{
 const regular=createBlockDocument({pageId:"a",scope,initial:[paragraph,oldCitation]});
 assert.throws(()=>controller(regular).command(intent()));assert.equal(regular.active().length,2);
 const model=local(),ctl=controller(model),n=note();n.body="cambio";
 for(const candidate of [intent({confirmed:false}),intent({projection:project(n)}),intent({projection:project(note(),{uid:"bob"}),review:review(project(note(),{uid:"bob"}))})]){
  assert.throws(()=>ctl.command(candidate));assert.equal(model.active().length,2);assert.equal(model.structureRevision,1);
 }
});
test("rich edits around V2 retain exact evidence and reject candidate mutation",()=>{
 const model=local(),ctl=controller(model);ctl.command(intent());
 const evidence=model.get("new1").payload,stale=createRichProjection(model);
 const candidate=ctl.json();candidate.content[0].content=[{type:"text",text:"Después"}];
 assert.equal(ctl.accept(candidate),1);assert.equal(model.get("new1").payload,evidence);
 assert.throws(()=>stale.read(stale.json));
 const malicious=ctl.json();malicious.content[1].content=[{type:"text",text:"Otra cita"}];
 assert.throws(()=>ctl.accept(malicious));assert.equal(model.get("new1").payload,evidence);
 assert.throws(()=>model.update("new1",{...evidence,literal:"Otra cita"}));
});
test("local duplication and undo redo preserve complete versioned evidence",()=>{
 const model=local(),ctl=controller(model);ctl.command(intent());
 const original=model.get("new1").payload;
 const duplicate=ctl.command({kind:"duplicate",id:"new1"}).result;
 assert.equal(duplicate.typeVersion,2);assert.deepEqual(duplicate.payload,original);
 ctl.command({kind:"undo"});assert.equal(model.get(duplicate.id),null);
 ctl.command({kind:"redo"});assert.deepEqual(model.get(duplicate.id).payload,original);
 ctl.command({kind:"archive",id:"new1"});ctl.command({kind:"restore",id:"new1"});
 assert.deepEqual(model.get("new1").payload,original);
});
test("opt-in does not make unknown future versions editable or enable physical encoding",()=>{
 const model=createLocalNotebookBlockDocument({uid:"alice",pageId:"a",scope,initial:[{...paragraph,typeVersion:99}]});
 assert.equal(model.readOnly,true);
 const m=local(),r=controller(m).command(intent()).result;
 assert.throws(()=>encodeBlockRecord(r,{},scope),{code:"READ_ONLY"});
});

test("copy historical citation as plain text preserves literal and consulted edition without internal IDs",()=>{
 const c=record(),text=clipboardReferenceText(c);
 assert.ok(text.startsWith(literal+"\n"));
 for(const value of ["Traductor ficticio","Editorial consultada","2020","12–13"])assert.ok(text.includes(value));
 assert.ok(!text.includes("Nota de origen:"));assert.ok(!text.includes("sourceRef"));
 assert.equal(clipboardReferenceText({...c,typeVersion:1,payload:legacy}),"Cita anterior\nEdición anterior · page: 1");
});
