import test from "node:test";
import assert from "node:assert/strict";
import {createEmulatorNotebookReadSession,createNotebookProjection} from "../js/workspace/application/notebook-projection.js";
import {createAuthorizedNotebookCatalog,createUnifiedReferenceCatalog} from "../js/workspace/application/unified-reference-catalog.js";
import {createAuthorizedNotebookConsultation,createAuthorizedNotebookSelectionConsultation,createNotebookConsultation} from "../js/workspace/application/notebook-consultation.js";
import {createNotebookConsultationSession} from "../js/workspace/application/notebook-consultation-session.js";
import {createLocalNotebookBlockDocument} from "../js/workspace/domain/block-document.js";
import {createPageTree} from "../js/workspace/domain/page-tree.js";
import {createRichEditorController} from "../js/workspace/application/rich-editor-controller.js";
import {newResearchNote} from "../js/research-notes-model.js";
const uid="alice",scope={scopeKind:"project",projectId:"p"};
const work={id:"w",title:"Obra ficticia",authors:[{name:"Autor ficticio"}],year:1900,type:"book"};
const note={id:"n",...newResearchNote(work,{type:"quote",body:"Literal ficticio",locator:{type:"page",value:"12"}})};
const ref={kind:"note",...scope,id:"n"};
function setup(){
 const pages=createPageTree();pages.create({id:"a",title:"Actual"});pages.create({id:"b",title:"Otra página"});
 const model=createLocalNotebookBlockDocument({uid,scope,pageId:"a"});
 model.insert({id:"note",type:"noteRef",payload:{ref}});
 model.insert({id:"page",type:"pageRef",payload:{ref:{kind:"page",...scope,id:"b"}}});
 let context={uid,emailVerified:true,epoch:"one"},notify,notes=[note];
 const part=records=>({records,fromCache:false,hasPendingWrites:false});
 const project={id:"p",exists:true,fromCache:false,hasPendingWrites:false};
 const driver={environment:"emulator",readContext:()=>context,subscribeOwnerChange(fn){notify=fn;return()=>{notify=null;};},
  async readBundle(){return {uid,epoch:"one",projectId:"p",library:part([work]),works:part([work]),notes:part(notes),projectBefore:project,projectAfter:project};}};
 const session=createEmulatorNotebookReadSession({uid,scope,driver});
 const catalog=createAuthorizedNotebookCatalog({uid,scope,pageId:"a",pages,session});
 const consultation=createAuthorizedNotebookConsultation({uid,model,pages,session});
 return {session,catalog,consultation,pages,model,update:n=>{notes=n;},revoke:()=>{context=null;notify?.();}};
}
test("authorized catalog waits for confirmed read, including page-only queries",async()=>{
 const {session,catalog}=setup();assert.throws(()=>catalog.search({category:"pages"}),{code:"READ_ONLY"});
 await session.read();const r=catalog.search();
 assert.equal(r.total,5);assert.equal(r.identity.synthetic,false);
 assert.ok(r.entries.every(e=>e.action==="inspect"));
 assert.equal(catalog.search({category:"citations"}).entries[0].detail.includes("captura no habilitada"),true);
 session.destroy();
});
test("authorized selection exposes no insertion descriptor or historical capture",async()=>{
 const {session,catalog,model}=setup();await session.read();
 for(const key of ["note:n","capture:n","workLibrary:w","workProject:w","page:b"]){
  const selected=catalog.select(key);assert.equal(selected.action,"inspect");
  assert.equal(Object.hasOwn(selected,"payload"),false);assert.equal(Object.hasOwn(selected,"review"),false);
 }
 const before=model.snapshot(),ctl=createRichEditorController({model,unifiedCatalog:catalog,allocateId:()=>"new"});
 assert.throws(()=>ctl.command({kind:"unifiedReference",key:"note:n"}));
 assert.deepEqual(model.snapshot(),before);session.destroy();
});
test("synthetic consumers cannot accept authorized session projections",async()=>{
 const {session,pages,model}=setup();await session.read();
 const readProjection=()=>session.current;
 const catalog=createUnifiedReferenceCatalog({uid,scope,pageId:"a",pages,readProjection});
 const consultation=createNotebookConsultation({uid,model,pages,readProjection});
 assert.throws(()=>catalog.search(),{code:"CONFLICT"});assert.throws(()=>consultation.describe("note"),{code:"CONFLICT"});
 session.destroy();
});
test("authorized consultation refreshes live note without modifying model",async()=>{
 const {session,consultation,model,update}=setup(),before=model.snapshot();await session.read();
 const view=createNotebookConsultationSession({consultation});
 assert.equal(view.open("note").body,"Literal ficticio");assert.equal(view.current.synthetic,false);
 update([{...note,body:"Actualizada"}]);await session.read();
 assert.equal(view.refresh().item.body,"Actualizada");assert.deepEqual(model.snapshot(),before);
 update([]);await session.read();assert.equal(view.refresh().item.available,false);
 view.destroy();session.destroy();
});
test("owner loss rejects search, selection and both page and note consultation",async()=>{
 const {session,catalog,consultation,revoke}=setup();await session.read();
 const view=createNotebookConsultationSession({consultation});view.open("note");
 revoke();assert.equal(session.ended,true);
 assert.throws(()=>catalog.search(),{code:"SESSION_ENDED"});
 assert.throws(()=>catalog.select("note:n"),{code:"SESSION_ENDED"});
 assert.throws(()=>consultation.describe("page"),{code:"SESSION_ENDED"});
 assert.deepEqual(view.refresh(),{kind:"invalidated"});assert.equal(view.current,null);
});
test("authorized factories reject other owner, scope and synthetic session",()=>{
 const {session,pages,model}=setup();
 for(const input of [{uid:"bob",scope,session},{uid,scope:{scopeKind:"personal"},session},
 {uid,scope,session:{identity:{uid,scope,synthetic:true}}}]){
  assert.throws(()=>createAuthorizedNotebookCatalog({...input,pageId:"a",pages}),{code:"READ_ONLY"});
 }
 assert.throws(()=>createAuthorizedNotebookConsultation({uid:"bob",model,pages,session}),{code:"READ_ONLY"});session.destroy();
});
test("invalidation observers clear consumer state on refresh and terminal owner loss",async()=>{
 const {session,revoke}=setup(),events=[];const off=session.subscribeInvalidation(r=>events.push(r));
 const removed=[];session.subscribeInvalidation(r=>{removed.push(r);throw Error("consumer");});
 await session.read();assert.deepEqual(events,["refresh"]);session.invalidate();assert.deepEqual(events,["refresh","data"]);
 off();revoke();assert.deepEqual(events,["refresh","data"]);assert.deepEqual(removed,["refresh","data","owner"]);
 assert.throws(()=>session.subscribeInvalidation(()=>{}),{code:"SESSION_ENDED"});
});

test("selected authorized reference is inspected without creating a block or historical citation",async()=>{
 const {session,pages,model,revoke}=setup(),before=model.snapshot();
 const inspection=createAuthorizedNotebookSelectionConsultation({uid,scope,pageId:"a",pages,session});
 await session.read();
 assert.equal(inspection.describe("note:n").body,"Literal ficticio");
 assert.equal(inspection.describe("capture:n").status,"Fragmento actual · captura histórica no habilitada");
 assert.equal(inspection.describe("workLibrary:w").kind,"work");
 assert.equal(inspection.describe("page:b").title,"Otra página");
 assert.deepEqual(model.snapshot(),before);
 revoke();assert.throws(()=>inspection.describe("page:b"),{code:"SESSION_ENDED"});
});
test("inspection never substitutes a removed note after confirmed refresh",async()=>{
 const {session,pages,update}=setup();
 const inspection=createAuthorizedNotebookSelectionConsultation({uid,scope,pageId:"a",pages,session});
 await session.read();assert.equal(inspection.describe("note:n").available,true);
 update([]);await session.read();assert.throws(()=>inspection.describe("note:n"),{code:"NOT_FOUND"});session.destroy();
});
