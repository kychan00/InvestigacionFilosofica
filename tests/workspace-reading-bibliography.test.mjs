import test from "node:test";
import assert from "node:assert/strict";
import {createSyntheticReadingBibliography} from "../js/workspace/application/reading-bibliography.js";
import {normalizeWorkBibliography} from "../js/research-work-bibliography.js";
import {newResearchNote} from "../js/research-notes-model.js";
import {createNotebookProjection} from "../js/workspace/application/notebook-projection.js";
const uid="alice",scope={scopeKind:"project",projectId:"p"};
const work={id:"w",title:"Ontología ficticia",type:"book",year:1900,publisher:"Editorial registrada",doi:"10.1234/registered",authors:[{name:"Autor QA",sourceName:"QA, Autor"}]};
const ref=(id="w",projectId="p")=>({kind:"workProject",scopeKind:"project",projectId,id});
const ficha=(patch={})=>({id:"w",...normalizeWorkBibliography({edition:{year:2020,translator:"Traductora QA",publisher:"Editorial consultada"},bibliography:{title:"Otra edición QA",kind:"book",authors:"QA, A."},...patch})});
const snap=(patch={})=>({uid,projectId:"p",synthetic:true,library:[work],works:[work],notes:[],bibliographies:[],...patch});
const create=(snapshot=snap(),owner=scope,account=uid)=>createSyntheticReadingBibliography({uid:account,scope:owner,snapshot});
test("registered defaults remain distinct from an unspecified consulted edition",()=>{
 const row=create().get(ref());
 assert.equal(row.registered.source.year,1900);assert.equal(row.registered.apa.origin,"registered");
 assert.match(row.registered.apa.reference,/1900/);
 assert.equal(row.privateStatus,"absent");assert.equal(row.privateRecord,null);assert.equal(row.consultation,"notEstablished");
});
test("private edition uses existing APA formatter without borrowing catalog date DOI or publisher",()=>{
 const row=create(snap({bibliographies:[ficha()]})).get(ref());
 assert.equal(row.privateStatus,"available");assert.equal(row.privateRecord.apa.origin,"privateRecord");
 assert.match(row.privateRecord.apa.reference,/2020/);assert.match(row.privateRecord.apa.reference,/Traductora QA/);
 assert.doesNotMatch(row.privateRecord.apa.reference,/1900|registered|Editorial registrada/);
 assert.equal(row.registered.source.doi,"10.1234/registered");assert.equal(row.consultation,"notEstablished");
});
test("incomplete private sheet cannot inherit authors title or publisher from the catalog",()=>{
 const incomplete=ficha({edition:{},bibliography:{kind:"book"}});
 const row=create(snap({bibliographies:[incomplete]})).get(ref());
 assert.equal(row.privateRecord.fields.edition.year,null);assert.equal(row.privateRecord.apa.reference,null);
 assert.equal(row.privateRecord.apa.referenceReady,false);assert.ok(row.privateRecord.apa.warnings.length>0);
 assert.equal(row.registered.apa.referenceReady,true);
});
test("unknown private year stays unknown even with otherwise complete APA fields",()=>{
 const row=create(snap({bibliographies:[ficha({edition:{publisher:"Editorial QA"}})]})).get(ref());
 assert.equal(row.privateRecord.fields.edition.year,null);
 assert.match(row.privateRecord.apa.reference,/s\. f\./);
 assert.ok(row.privateRecord.apa.needsReview);assert.doesNotMatch(row.privateRecord.apa.reference,/1900/);
});
test("same-title editions have separate typed identity and never share sheets by title",()=>{
 const other={...work,id:"edition-two",year:2000};
 const view=create(snap({works:[work,other],bibliographies:[ficha()]}));
 assert.equal(view.list().length,2);assert.equal(view.get(ref()).privateStatus,"available");
 assert.equal(view.get(ref("edition-two")).privateStatus,"absent");
});
test("malformed or future private records are reported and not substituted by registered defaults",()=>{
 for(const raw of [{...ficha(),edition:{...ficha().edition,year:"2020"}},{...ficha(),edition:{...ficha().edition,extra:"future"}},{...ficha(),bibliography:{...ficha().bibliography,url:"javascript:alert(1)"}}]){
  const view=create(snap({bibliographies:[raw]})),row=view.get(ref());
  assert.equal(row.privateStatus,"incompatible");assert.equal(row.privateRecord,null);
  assert.deepEqual(view.issues(),[{id:"w",reason:"invalidPrivateRecord"}]);
 }
});
test("ambiguous identity and out-of-scope reference fail closed; unassigned sheets are invisible",()=>{
 const view=create(snap({bibliographies:[{...ficha(),id:"unassigned"}]}));
 assert.equal(view.get(ref()).privateStatus,"absent");
 assert.throws(()=>view.get(ref("unassigned")),{code:"NOT_FOUND"});
 assert.throws(()=>view.get(ref("w","q")),{code:"INVALID"});
 assert.throws(()=>view.get({kind:"workLibrary",scopeKind:"library",id:"w"}),{code:"INVALID"});
 assert.throws(()=>create(snap({bibliographies:[ficha(),ficha()]})),{code:"INVALID"});
 assert.throws(()=>create(snap({uid:"bob"})),{code:"READ_ONLY"});
 assert.throws(()=>create(snap({synthetic:false})),{code:"READ_ONLY"});
});
test("new bibliographic projection never changes note literal or consulted edition",()=>{
 const n={id:"n",...newResearchNote(work,{type:"quote",body:"  λόγος QA  ",locator:{type:"page",value:"12"},edition:{year:1980,translator:"Traductor histórico"}})};
 const snapshot=snap({notes:[n],bibliographies:[ficha()]}),projection=createNotebookProjection({uid,scope,snapshot});
 const noteRef={kind:"note",...scope,id:"n"},before=projection.citationEvidence(noteRef);
 create(snapshot).get(ref());
 assert.deepEqual(projection.citationEvidence(noteRef),before);
 assert.equal(n.edition.year,1980);assert.equal(n.body,"  λόγος QA  ");
});
test("snapshot view is immutable and closes without retaining its row index",()=>{
 const f=ficha(),view=create(snap({bibliographies:[f]}));f.edition.year=2021;
 const row=view.get(ref());assert.equal(row.privateRecord.fields.edition.year,2020);assert.ok(Object.isFrozen(row.privateRecord.fields.edition));
 view.close();assert.throws(()=>view.list(),{code:"SESSION_ENDED"});assert.throws(()=>view.issues(),{code:"SESSION_ENDED"});
});
test("registered author list beyond legacy formatter capacity is not export-ready",()=>{
 const long={...work,authors:Array.from({length:41},(_,i)=>({name:"QA "+i,sourceName:"QA, Autor"}))};
 const row=create(snap({works:[long]})).get(ref());
 assert.equal(row.registered.apa.reference,null);assert.equal(row.registered.apa.referenceReady,false);assert.ok(row.registered.apa.needsReview);
});

test("invalid assignment is visible as a review issue, not silently counted as a usable reading",()=>{
 const view=create(snap({works:[work,{id:"unsupported:identity",title:"Otro registro"}]}));
 assert.equal(view.list().length,1);assert.ok(view.issues().some(i=>i.reason==="unsupportedIdentity"));
 assert.throws(()=>view.get(ref("unsupported:identity")),{code:"INVALID"});
});
