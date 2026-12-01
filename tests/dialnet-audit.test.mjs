import test from "node:test";
import assert from "node:assert/strict";
import {benchmarkDialnet} from "../scripts/recovery/benchmark-dialnet.mjs";
import {buildDialnetIndex} from "../src/core/dialnet-index.js";
import {contrastDialnetRecord} from "../src/core/dialnet-contrast.js";
import {readFileSync} from "node:fs";

test("recovery policy synthetic benchmark gates",()=>{
 const b=benchmarkDialnet({size:1000});
 assert.ok(Object.values(b.gates).every(Boolean),JSON.stringify(b,null,2));
 assert.equal(b.metrics.fp,0);
});
test("common tokens alone do not exhaust candidate budget",()=>{
 const metadata={title:["Arte y negatividad"],identifier:[]};
 const create=(id,title)=>({provider:"dialnet",schema_version:1,status:"active",oai_id:id,metadata:{...metadata,title:[title]}});
 const records=[create("target","Arte y negatividad"),...Array.from({length:300},(_,i)=>create("d"+i,"Arte y estética moderna número "+i))];
 const index=buildDialnetIndex({provider:"dialnet",schemaVersion:1,id:"s",observedAt:"2026-11-30T00:00:00Z",complete:true,records});
 const result=index.lookup({title:"Arte y negatividad"});
 assert.equal(result.complete,true);
 assert.deepEqual(result.records.map(x=>x.oai_id),["target"]);
});
test("real bibliographic smoke case, hand-transcribed public citation not OAI evidence",()=>{
 const work={type:"journal-article",title:"Arte y negatividad: releyendo a Adorno",authors:[{name:"Gerard Vilar"}],year:2018,journal:"Artcultura: Revista de História, Cultura e Arte"};
 const url="https://dialnet.unirioja.es/servlet/articulo?codigo=8227130";
 // Synthetic envelope and ID: actual bibliographic facts, not harvested XML.
 const record={provider:"dialnet",schema_version:1,status:"active",oai_id:"fixture:vilar",record_url:url,record_url_candidates:[url],metadata:{title:[work.title],creator:["Gerard Vilar"],date:["2018"],source:[work.journal],identifier:[]}};
 assert.equal(contrastDialnetRecord(work,record).status,"strong-candidate");
 // Independent institutional variant is not silently equated to another name.
 assert.equal(contrastDialnetRecord({...work,authors:[{name:"G. Vilar Roca"}]},record).status,"ambiguous");
});
test("record UI retains external search and only renders reviewed link conditionally",()=>{
 const app=readFileSync(new URL("../js/app.js",import.meta.url),"utf8");
 assert.match(app,/dialnetAccess\.status === "reviewed-record" && dialnetAccess\.recordUrl/);
 assert.match(app,/Registro en Dialnet/);
 assert.match(app,/Buscar en Dialnet/);
 assert.match(app,/texto completo no comprobado/);
});
