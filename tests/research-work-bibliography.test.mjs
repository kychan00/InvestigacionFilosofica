import test from "node:test";
import assert from "node:assert/strict";
import {workBibliographicDefaults,manualBibliography,normalizeWorkBibliography} from "../js/research-work-bibliography.js";
import {formatApa} from "../js/research-citations-apa.js";
const work={id:"w",title:"Estética",year:2024,type:"journal-article",journal:"Revista",volume:"2",issue:"3",pages:"20–40",doi:"10.1234/test",referenceUrl:"https://example.org/a",authors:[{name:"Ana García",sourceName:"García, Ana"}]};
test("public source prefill preserves available publication facts and creates APA",()=>{
 const d=workBibliographicDefaults(work);assert.equal(d.edition.year,2024);assert.equal(d.bibliography.authors,"García, A.");assert.equal(d.bibliography.pages,"20–40");assert.equal(d.bibliography.doi,"10.1234/test");
 const f=formatApa({...d,source:work,type:"quote",locator:{type:"page",value:"25"},body:"Texto"});assert.ok(f.referenceReady);assert.match(f.reference,/20–40/);assert.match(f.text,/p\. 25/);
});
test("unknown authors and editions remain unguessed; private overrides win",()=>{
 const d=workBibliographicDefaults({...work,authors:[{name:"Ana María García López"}],year:null});assert.equal(d.bibliography.authors,"");assert.equal(d.edition.year,null);
 const saved=normalizeWorkBibliography({edition:{year:1999},bibliography:{authors:"García López, A. M.",title:"Mi edición",kind:"book"}});
 assert.deepEqual(workBibliographicDefaults(work,saved),saved);
 assert.throws(()=>normalizeWorkBibliography({bibliography:{authors:"Ana María García López"}}),/apa-author-format/);
});
test("manual entry derives only fields supplied by the researcher",()=>{
 const d=manualBibliography({id:"m",title:"Libro",type:"Libro",year:2000,authors:[{name:"Pérez, Ana"}]},{edition:{year:"2001"},bibliography:{publisher:"Editorial privada",authors:""}});
 assert.equal(d.bibliography.kind,"book");assert.equal(d.bibliography.authors,"Pérez, A.");assert.equal(d.edition.year,2001);assert.equal(d.bibliography.publisher,"Editorial privada");
});
