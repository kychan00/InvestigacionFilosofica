import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { noteScope, noteDocumentId, newResearchNote, editResearchNote, normalizeNoteInput, captureNoteSource } from "../js/research-notes-model.js";
const work = {id:"work-a", title:"Sample", authors:[{name:"A. Author"}], year:2020, doi:"10.1234/sample"};
const input = {type:"quote", body:"  Exact text.\nSecond line.  ", locator:{type:"page",value:"45–46"}};
test("scope is per verified owner and project; IDs cannot escape collections", () => {
  assert.deepEqual(noteScope("a","p"), ["users","a","projects","p"]);
  assert.notDeepEqual(noteScope("a","p"),noteScope("b","p"));
  assert.notDeepEqual(noteScope("a","p"),noteScope("a","q"));
  for (const bad of ["","../x","a/b",".","..","__reserved__"]) assert.throws(()=>noteDocumentId(bad));
});
test("literal quotation preserves whitespace and requires a locator", () => {
  const n = newResearchNote(work,input);
  assert.equal(n.body,input.body);
  assert.equal(n.locator.value,"45–46");
  assert.throws(()=>normalizeNoteInput({...input,locator:{value:""}}));
  assert.throws(()=>normalizeNoteInput({...input,body:" "}));
  assert.throws(()=>normalizeNoteInput({...input,body:"x".repeat(24001)}));
  assert.throws(()=>normalizeNoteInput({...input,type:"invalid"}));
});
test("source remains available after removing work and cannot be rewritten by an edit", () => {
  const n = newResearchNote(work,input);
  const edited = editResearchNote(n,{...input,body:"New text",source:{title:"Wrong"},workId:"other"});
  assert.equal(edited.source,undefined);
  assert.equal(n.source.title,"Sample");
  assert.equal(n.source.workId,"work-a");
  assert.equal(n.source.year,2020);
  assert.equal(n.edition.year,null);
  assert.equal(n.source.publicationPages,"");
});
test("notes can opt out of local atlas; missing citation metadata stays missing", () => {
  const n = newResearchNote({id:"w",title:"Unknown",referenceUrl:"javascript:alert(1)"},{
    type:"idea",body:"My idea",tags:["x","x"," y "],includeInAtlas:false});
  assert.deepEqual(n.tags,["x","y"]);
  assert.equal(n.includeInAtlas,false);
  assert.equal(n.source.url,"");
  assert.equal(n.source.year,null);
  assert.equal(n.source.doi,"");
  assert.deepEqual(n.source.authors,[]);
  assert.equal(captureNoteSource(work).doi,"10.1234/sample");
});
test("private repository checks owner, uses private transactions and no external analytics", () => {
  const store = readFileSync(new URL("../js/research-notes-store.js",import.meta.url),"utf8");
  const rules = readFileSync(new URL("../firestore.rules",import.meta.url),"utf8");
  assert.match(store,/auth\?\.currentUser\?\.uid !== uid/);
  assert.match(store,/emailVerified !== true/);
  assert.match(store,/runTransaction/);
  assert.match(store,/noteScope\(uid, projectId\)/);
  assert.doesNotMatch(store,/fetch\(|supabase|localStorage|sessionStorage|analytics|openai/i);
  assert.match(rules,/request\.auth\.uid\s*==\s*userId/);
  assert.match(rules,/request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rules,/match \/\{document=\*\*\}/);
  const data = readFileSync(new URL("../js/user-data.js",import.meta.url),"utf8");
  assert.match(data,/for \(const childCollection of \["subprojects", "works", "authors", \.\.\.NOTE_COLLECTIONS\]\)/);
  const detach = data.split("export async function detachWorkFromProject")[1].split("export function subscribeProjectWorks")[0];
  assert.doesNotMatch(detach,/notes|noteLinks|noteBoards/);
});
