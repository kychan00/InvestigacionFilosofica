import test from "node:test";
import assert from "node:assert/strict";
import {formatApa,parseApaAuthors,initialApaAuthors} from "../js/research-citations-apa.js";
const source={title:"Título",authors:[{name:"Ana García López"}],year:2020,type:"journal-article",journal:"Revista",volume:"12",issue:"2",publicationPages:"1–20",doi:"10.1234/test"};
const base={type:"quote",body:"Texto de ejemplo",source,locator:{type:"page",value:"5"},bibliography:{authors:"García López, A."}};
test("short quotation preserves compound surname and literal text",()=>{
 const r=formatApa(base);assert.equal(r.text,"“Texto de ejemplo” (García López, 2020, p. 5).");assert.equal(r.referenceReady,true);
 assert.equal(r.reference,"García López, A.. (2020). Título. Revista, 12(2), 1–20. https://doi.org/10.1234/test".replace("A..","A."));
 assert.match(r.referenceHtml,/<i>Revista<\/i>, <i>12<\/i>/);
});
test("40 words block; narrative and page ranges",()=>{
 const n={...base,body:Array(40).fill("palabra").join(" "),locator:{type:"page",value:"5–6"}};
 const r=formatApa(n);assert.equal(r.block,true);assert.match(r.text,/\.\s+\(García López, 2020, pp\. 5–6\)$/);assert.match(r.html,/<blockquote/);
 assert.equal(formatApa(base,{mode:"narrative"}).text,"García López (2020) “Texto de ejemplo” (p. 5).");
});
test("explicit translation metadata and no original DOI reuse",()=>{
 const r=formatApa({...base,source:{...source,type:"book",journal:""},edition:{year:2000,originalYear:1807,translator:"A. Traductor",publisher:"Editorial"},bibliography:{kind:"book",authors:"García López, A."}});
 assert.match(r.text,/1807\/2000/);assert.match(r.reference,/Trabajo original publicado en 1807/);assert.doesNotMatch(r.reference,/10\.1234/);
});
test("do not infer surnames, attribute personal thoughts or make up locator",()=>{
 assert.equal(formatApa({...base,bibliography:{}}).citationReady,false);
 assert.equal(formatApa({...base,locator:{}}).citationReady,false);
 assert.equal(formatApa({...base,type:"reflection"}).text,"(García López, 2020, p. 5)");
 assert.match(formatApa({...base,type:"idea"},{asParaphrase:true}).text,/Texto de ejemplo/);
 assert.equal(initialApaAuthors({authors:[{sourceName:"García López, Ana María"}]}),"García López, A. M.");
 assert.throws(()=>parseApaAuthors("Ana García López"));
});
test("multiple authors, institutional authors, safe HTML",()=>{
 assert.match(formatApa({...base,bibliography:{authors:"Pérez, A.; Ruiz, B.; López, C."}}).text,/Pérez et al\./);
 assert.match(formatApa({...base,bibliography:{authors:"=Instituto de Filosofía"}}).text,/Instituto de Filosofía/);
 assert.doesNotMatch(formatApa({...base,body:"<script>alert(1)</script>"}).html,/<script>/);
});
