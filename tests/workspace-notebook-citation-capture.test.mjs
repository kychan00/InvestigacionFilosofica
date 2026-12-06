import test from "node:test";
import assert from "node:assert/strict";
import {newResearchNote} from "../js/research-notes-model.js";
import {createNotebookProjection} from "../js/workspace/application/notebook-projection.js";
import {prepareNotebookCitation,confirmNotebookCitation,readNotebookCitationCapture} from "../js/workspace/application/notebook-citation-capture.js";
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
