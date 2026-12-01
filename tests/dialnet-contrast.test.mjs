import test from "node:test";
import assert from "node:assert/strict";
import { contrastDialnetRecord as contrast, resolveDialnetCandidates as resolve } from "../src/core/dialnet-contrast.js";

const work = {type:"journal-article", title:"Arte y negatividad en Adorno", authors:[{name:"Ana Pérez García"},{name:"Luis Ruiz"}], year:2021, journal:"Revista de Filosofía"};
const url = "https://dialnet.unirioja.es/servlet/articulo?codigo=123";
const base = {schema_version:1,provider:"dialnet",status:"active",oai_id:"oai:fixture:123",record_url:url,record_url_candidates:[url],
 metadata:{title:["Arte y negatividad en Adorno"],creator:["Pérez García, Ana","Ruiz, Luis"],date:["2021"],source:["Revista de Filosofía"],identifier:[]}};
const candidate = (fields={},extra={}) => ({...base,...extra,metadata:{...base.metadata,...fields}});

test("exact independent evidence yields a strong candidate, not verified access",()=>{
 const r=contrast(work,base);
 assert.equal(r.status,"strong-candidate");
 assert.equal(r.score,90);
 assert.equal(r.recordUrl,url);
 assert.deepEqual(r.contradictions,[]);
 assert.ok(r.evidence.includes("full-author-roster-exact"));
});
test("same DOI plus strong bibliographic evidence can compensate for missing journal and date",()=>{
 const r=contrast({...work,doi:"https://doi.org/10.1234/ABC"},candidate({identifier:["doi:10.1234/abc"],source:[],date:[]}));
 assert.equal(r.status,"strong-candidate");
 assert.ok(r.evidence.includes("doi-exact"));
});
test("conflicting DOI or authors override high scores",()=>{
 const r=contrast({...work,doi:"10.1234/a"},candidate({identifier:["10.1234/b"]}));
 assert.equal(r.status,"contradictory");
 assert.ok(r.contradictions.includes("doi-conflict"));
 const other=contrast(work,candidate({creator:["Pedro Gómez","Laura Díaz"]}));
 assert.equal(other.status,"contradictory");
 assert.equal(other.recordUrl,null);
});
test("shared DOI never overrides contradictory title, year or author",()=>{
 const w={...work,doi:"10.1234/a"};
 for(const f of [{title:["Lógica modal"]},{date:["1999"]},{creator:["Pedro Gómez"]}]){
   assert.equal(contrast(w,candidate({...f,identifier:["10.1234/a"]})).status,"contradictory");
 }
});
test("abbreviated or incomplete author lists abstain",()=>{
 for(const creator of [["A. Pérez García","L. Ruiz"],["Pérez García, Ana"],[],["Ana Pérez García","Ana Pérez García"]]){
   assert.equal(contrast(work,candidate({creator})).status,"ambiguous");
 }
});
test("title variants and fuzzy matches are not silently promoted",()=>{
 assert.equal(contrast({...work,title:"Arte y negatividad",titleVariants:[work.title]},base).status,"ambiguous");
 assert.equal(contrast({...work,title:"Arte y negatividad en el Adorno"},base).status,"ambiguous");
});
test("generic title, missing date, or source citation without exact journal abstains",()=>{
 assert.equal(contrast({...work,title:"Editorial"},candidate({title:["Editorial"]})).status,"ambiguous");
 assert.equal(contrast(work,candidate({date:[]})).status,"ambiguous");
 assert.equal(contrast(work,candidate({source:["Revista de Filosofía, 2021, 1(2)"]})).status,"ambiguous");
});
test("ambiguous identifiers and dates block promotion",()=>{
 assert.equal(contrast(work,candidate({identifier:["10.1234/a","10.1234/b"]})).status,"contradictory");
 assert.equal(contrast(work,candidate({date:["2021","2022"]})).status,"contradictory");
});
test("deleted, invalid schema, nonarticle and malformed records fail closed",()=>{
 for(const c of [null,{...base,status:"deleted"},{...base,schema_version:2},{...base,metadata:null}]){
   assert.equal(contrast(work,c).status,"insufficient");
 }
 assert.equal(contrast({...work,type:"book"},base).status,"insufficient");
});
test("untrusted or conflicting URLs never surface as strong candidates",()=>{
 const evil="https://dialnet.unirioja.es.evil.example/servlet/articulo?codigo=123";
 assert.equal(contrast(work,{...base,record_url:evil,record_url_candidates:[evil]}).recordUrl,null);
 assert.equal(contrast(work,{...base,record_url_candidates:[url,url.replace("123","456")]}).status,"contradictory");
});
test("resolver abstains when more than one candidate is plausible",()=>{
 const url2=url.replace("123","456");
 const second={...base,oai_id:"oai:fixture:456",record_url:url2,record_url_candidates:[url2]};
 assert.equal(resolve(work,[base,second]).status,"ambiguous");
 assert.equal(resolve(work,[base,candidate({date:[]})]).candidate,null);
 assert.equal(resolve(work,[base,candidate({title:["Lógica modal"]})]).status,"strong-candidate");
 assert.equal(resolve(work,[]).status,"no-match");
});
test("does not mutate input or overwrite DOI or source provenance",()=>{
 const before=JSON.stringify([work,base]);
 contrast(work,base);
 resolve(work,[base]);
 assert.equal(JSON.stringify([work,base]),before);
});

test("malformed additional evidence cannot be discarded to promote a candidate",()=>{
 assert.equal(contrast(work,candidate({creator:[...base.metadata.creator,null]})).status,"ambiguous");
 assert.equal(contrast(work,{...base,record_url_candidates:[url,"javascript:alert(1)"]}).status,"contradictory");
});
