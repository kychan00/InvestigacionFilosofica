import test from "node:test";
import assert from "node:assert/strict";
import {newResearchNote} from "../js/research-notes-model.js";
import {createPageTree} from "../js/workspace/domain/page-tree.js";
import {createBlockDocument,createLocalNotebookBlockDocument} from "../js/workspace/domain/block-document.js";
import {createNotebookProjection} from "../js/workspace/application/notebook-projection.js";
import {prepareNotebookCitation,confirmNotebookCitationBlock} from "../js/workspace/application/notebook-citation-capture.js";
import {createNotebookConsultation} from "../js/workspace/application/notebook-consultation.js";
import {createNotebookConsultationSession} from "../js/workspace/application/notebook-consultation-session.js";
const uid="alice",scope={scopeKind:"project",projectId:"p"};
const work={id:"w",title:"Obra ficticia",authors:[{name:"Autor ficticio"}],year:1900,type:"book"};
const literal="  λόγος — literal ficticio.\n  ";
const note=()=>({id:"n",...newResearchNote(work,{type:"quote",body:literal,locator:{type:"page",value:"12–13"},edition:{label:"Edición consultada",year:2020,translator:"Traductor ficticio"}})});
const nref={kind:"note",...scope,id:"n"};
function setup(){
 const pages=createPageTree();pages.create({id:"a",title:"Documento"});pages.create({id:"b",title:"Página vinculada"});
 let snapshot={synthetic:true,uid,projectId:"p",library:[work],works:[work],notes:[note()]};
 const readProjection=()=>createNotebookProjection({uid:snapshot.uid,scope,snapshot});
 const model=createLocalNotebookBlockDocument({uid,scope,pageId:"a"});
 for(const [id,type,ref] of [["page","pageRef",{kind:"page",...scope,id:"b"}],["library","workRef",{kind:"workLibrary",scopeKind:"library",id:"w"}],["project","workRef",{kind:"workProject",...scope,id:"w"}],["note","noteRef",nref]])model.insert({id,type,payload:{ref}});
 const projection=readProjection(),review=prepareNotebookCitation({projection,noteRef:nref});
 model.insertNotebookCitation({id:"capture",identity:projection.identity,descriptor:confirmNotebookCitationBlock({projection,review,confirmed:true})});
 const consultation=createNotebookConsultation({uid,model,pages,readProjection});
 return {consultation,model,pages,readProjection,update:patch=>{snapshot={...snapshot,...patch};}};
}
test("consultation distinguishes page metadata, library work and project reading",()=>{
 const {consultation}=setup();
 assert.equal(consultation.describe("page").title,"Página vinculada");
 assert.equal(consultation.describe("library").status,"Obra de biblioteca privada");
 assert.equal(consultation.describe("project").status,"Lectura del proyecto");
 assert.deepEqual(consultation.describe("project").supportedModes,["inline","side","modal","full"]);
 assert.equal(consultation.describe("project").readOnly,true);
});
test("live note refreshes but historical quote keeps exact literal and edition",()=>{
 const {consultation,update,model}=setup(),before=model.snapshot(),original=consultation.describe("capture");
 const changed=note();changed.body="Otra versión";changed.edition.year=2025;update({notes:[changed]});
 assert.equal(consultation.describe("note").body,"Otra versión");
 assert.deepEqual(consultation.describe("capture"),original);assert.equal(original.body,literal);
 assert.ok(original.details.some(d=>d.label==="Año consultado"&&d.value==="2020"));
 assert.ok(Object.isFrozen(original.details));assert.deepEqual(model.snapshot(),before);
});
test("removed note or work keeps evidence available but refuses live substitution",()=>{
 const {consultation,update}=setup();update({works:[],notes:[]});
 assert.equal(consultation.describe("project").available,false);
 assert.equal(consultation.describe("library").available,true);
 assert.equal(consultation.describe("note").available,false);
 const c=consultation.describe("capture");assert.equal(c.available,true);assert.equal(c.sourceAvailable,false);assert.equal(c.noteAvailable,false);assert.equal(c.body,literal);assert.equal(c.notices.length,2);
});
test("archived target page returns unavailable without deleting link",()=>{
 const {consultation,pages,model}=setup();pages.trash("b");
 assert.equal(consultation.describe("page").available,false);assert.equal(model.get("page").payload.ref.id,"b");
 pages.trash("a");assert.throws(()=>consultation.describe("capture"),{code:"NOT_FOUND"});
});
test("account change denies consultation including historical evidence",()=>{
 const {consultation,update}=setup();update({uid:"bob"});
 assert.throws(()=>consultation.describe("capture"),{code:"CONFLICT"});
 assert.throws(()=>consultation.describe("note"),{code:"CONFLICT"});
});
test("ordinary model and archived block cannot be used for local consultation",()=>{
 const {consultation,model,pages,readProjection}=setup();
 assert.throws(()=>createNotebookConsultation({uid,model:createBlockDocument({scope,pageId:"a"}),pages,readProjection}),{code:"INVALID"});
 model.trash("capture");assert.throws(()=>consultation.describe("capture"),{code:"NOT_FOUND"});
});
test("legacy V1 consultation preserves original format without upgrading it",()=>{
 const {consultation,model}=setup();
 model.insert({id:"legacy",type:"citationRef",payload:{literal:"Fragmento anterior",sourceRef:{kind:"workProject",...scope,id:"w"},edition:{title:"Edición anterior"},locator:{kind:"page",value:"1"}}});
 const v=consultation.describe("legacy");assert.equal(v.kind,"legacyCitation");assert.equal(v.body,"Fragmento anterior");assert.equal(model.get("legacy").typeVersion,1);
});

test("open consultation session refreshes live content without implicit reselection",()=>{
 const {consultation,update}=setup(),session=createNotebookConsultationSession({consultation});
 const first=session.open("note");assert.equal(session.refresh().kind,"unchanged");
 assert.throws(()=>session.open("project"));
 const n=note();n.body="Actualizada";update({notes:[n]});
 const changed=session.refresh();assert.equal(changed.kind,"updated");assert.equal(changed.item.id,first.id);assert.equal(changed.item.body,"Actualizada");
 update({notes:[]});assert.equal(session.refresh().item.available,false);
 session.close();assert.equal(session.current,null);assert.equal(session.refresh().kind,"idle");
});
test("open historical session preserves literal when source changes and clears on owner loss",()=>{
 const {consultation,update}=setup(),session=createNotebookConsultationSession({consultation});
 session.open("capture");update({works:[],notes:[]});
 const changed=session.refresh();assert.equal(changed.kind,"updated");assert.equal(changed.item.body,literal);
 update({uid:"bob"});assert.deepEqual(session.refresh(),{kind:"invalidated"});assert.equal(session.current,null);
 assert.equal(session.refresh().kind,"idle");assert.throws(()=>session.open("capture"),{code:"CONFLICT"});
});
test("archived block invalidates session and destroy is terminal",()=>{
 const {consultation,model}=setup(),session=createNotebookConsultationSession({consultation});
 session.open("page");model.trash("page");assert.deepEqual(session.refresh(),{kind:"invalidated"});
 assert.equal(session.current,null);session.destroy();assert.throws(()=>session.open("note"));
});
