import test from "node:test";
import assert from "node:assert/strict";
import {newResearchNote} from "../js/research-notes-model.js";
import {createNotebookProjection} from "../js/workspace/application/notebook-projection.js";
const scope={scopeKind:"project",projectId:"p"};
const work={id:"w",title:"Obra ficticia",authors:["Autora ficticia"],year:2001};
const body="  Texto ficticio: λόγος.\nSegunda línea.  ";
const makeNote=()=>({id:"n",...newResearchNote(work,{type:"quote",body,locator:{type:"page",value:"12"},edition:{label:"Edición consultada ficticia",year:2005,translator:"Traductor ficticio"},bibliography:{title:"Título de edición ficticio"}})});
const snapshot=(extra={})=>({synthetic:true,uid:"alice",projectId:"p",library:[work],works:[work],notes:[makeNote()],...extra});
const create=(s=snapshot(),owner=scope,uid="alice")=>createNotebookProjection({uid,scope:owner,snapshot:s});
const noteRef={kind:"note",...scope,id:"n"};
test("typed references distinguish assignment and library with equal IDs",()=>{
 const p=create(),entries=p.entries("workRef");
 assert.equal(entries.length,2);assert.notEqual(entries[0].id,entries[1].id);
 assert.equal(p.select("workRef","workProject:w").payload.ref.projectId,"p");
 assert.equal(p.select("workRef","workLibrary:w").payload.ref.scopeKind,"library");
});
test("note reference uses canonical original and exact text without mutating it",()=>{
 const s=snapshot(),p=create(s),n=p.resolve(noteRef);
 assert.equal(n.body,body);assert.equal(n.revision,null);assert.ok(Object.isFrozen(n.source.metadata));
 s.notes[0].body="Changed";assert.equal(p.resolve(noteRef).body,body);
 assert.equal(create(s).resolve(noteRef).body,"Changed");
});
test("citation evidence preserves exact literal, locator and consulted edition; no invented revision",()=>{
 const p=create(),e=p.citationEvidence(noteRef);
 assert.equal(e.literal,body);assert.equal(e.noteRevision,null);assert.equal(e.locator.value,"12");
 assert.equal(e.edition.label,"Edición consultada ficticia");assert.equal(e.edition.translator,"Traductor ficticio");
 assert.equal(e.bibliography.title,"Título de edición ficticio");
 assert.equal(p.entries("citationRef").length,0);assert.equal(e.sourceAvailable,true);
});
test("removed work leaves historical evidence intact; removed note is unavailable",()=>{
 const p=create(snapshot({works:[]}));
 assert.equal(p.citationEvidence(noteRef).literal,body);assert.equal(p.citationEvidence(noteRef).sourceAvailable,false);
 const removed=create(snapshot({notes:[]}));
 assert.equal(removed.resolve(noteRef),null);
 assert.equal(removed.describe({type:"noteRef",payload:{ref:noteRef}}).available,false);
});
test("scope and account mismatch fail closed; only synthetic snapshots permitted",()=>{
 assert.throws(()=>create(snapshot({uid:"bob"})));assert.throws(()=>create(snapshot({projectId:"q"})));
 assert.throws(()=>create(snapshot({synthetic:false})));
 assert.equal(create().resolve({...noteRef,projectId:"q"}),null);
 assert.equal(create().resolve({...noteRef,uid:"bob"}),null);
});
test("personal workspace sees only owner library, not project notes",()=>{
 const owner={scopeKind:"personal"},p=create(snapshot({projectId:null,works:[],notes:[]}),owner);
 assert.equal(p.entries("noteRef").length,0);assert.equal(p.entries("workRef").length,1);
 assert.throws(()=>create(snapshot({projectId:null}),owner));
});
test("legacy incompatible identity is reported and never silently rekeyed",()=>{
 const n={...makeNote(),id:"legacy id"};
 const p=create(snapshot({notes:[n]}));assert.equal(p.entries("noteRef").length,0);
 assert.equal(p.issues()[0].reason,"unsupportedIdentity");
 assert.throws(()=>create(snapshot({notes:[n,n]})));
});
test("invalid quote is reported; no reidentification by title or inferred locator",()=>{
 const n=makeNote();n.locator.value="";
 const p=create(snapshot({notes:[n]}));assert.equal(p.citationEvidence(noteRef),null);
 assert.equal(p.issues()[0].reason,"invalidRecord");
 assert.throws(()=>create(snapshot({works:[work,work]})));
});
test("non-quote note never supplies citation evidence",()=>{
 const n={id:"n",...newResearchNote(work,{type:"reflection",body:"Reflexión ficticia"})};
 assert.equal(create(snapshot({notes:[n]})).citationEvidence(noteRef),null);
});
