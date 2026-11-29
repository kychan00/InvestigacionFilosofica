import test from "node:test";
import assert from "node:assert/strict";
import {normalizeRelation,relationId,noteAffinities,buildNoteAtlas,ATLAS_NOTE_LIMIT} from "../js/research-notes-atlas-model.js";
import {readFileSync} from "node:fs";
const n=(id,body,includeInAtlas=true)=>({id,body,includeInAtlas,source:{workId:id==="a"?"w1":"w2"}});
const notes=[n("a","autonomía arte estética sociedad"),n("b","autonomía arte estética sociedad"),n("c","lógica predicado inferencia"),n("d","autonomía arte estética sociedad",false)];
test("manual links are unique per pair and preserve direction and relation kind",()=>{
 assert.equal(relationId("a","b"),relationId("b","a"));
 assert.notEqual(relationId("a|b","c"),relationId("a","b|c"));
 assert.throws(()=>relationId("a","a"));
 assert.throws(()=>normalizeRelation({fromId:"a",toId:"b",type:"invented"}));
 assert.equal(normalizeRelation({fromId:"b",toId:"a",type:"foundation"}).fromId,"b");
});
test("local lexical affinity excludes opted out notes, avoids manual duplicates and exposes shared terms",()=>{
 const a=noteAffinities(notes);
 assert.equal(a.length,1);assert.ok(a[0].score>.9);assert.ok(a[0].terms.includes("autonomia"));
 assert.equal(noteAffinities(notes,[normalizeRelation({fromId:"a",toId:"b",type:"contradiction"})]).length,0);
});
test("graph retains provenance and filters manual edges to included endpoints",()=>{
 const links=[normalizeRelation({fromId:"a",toId:"b",type:"comparison"}),normalizeRelation({fromId:"b",toId:"d",type:"affinity"})];
 const g=buildNoteAtlas(notes,links);
 assert.equal(g.notes.length,3);assert.equal(g.groups.length,2);assert.equal(g.manual.length,1);assert.equal(g.suggested.length,0);
 const large=buildNoteAtlas(Array.from({length:100},(_,i)=>n("n"+i,"texto de prueba")),[],{suggestions:false});
 assert.equal(large.notes.length,ATLAS_NOTE_LIMIT);assert.equal(large.total,100);
});
test("private storage validates both endpoints and deletes adjacent relations with notes",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const s=read("js/research-notes-store.js"),a=read("js/research-notes-atlas.js");
 assert.match(s,/tx\.get\(refFor\(path,link.fromId\)\)/);assert.match(s,/MAX_LINKS_PER_NOTE/);
 assert.match(s,/tx\.delete\(l.ref\)/);assert.match(s,/tx\.update\(neighbor.ref/);
 assert.match(a,/token!==revision/);assert.doesNotMatch(a,/innerHTML|localStorage|fetch\(/);
 assert.match(read("perfil.html"),/data-note-atlas-graph/);
});
