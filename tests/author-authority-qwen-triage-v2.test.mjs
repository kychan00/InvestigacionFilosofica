import test from "node:test";
import assert from "node:assert/strict";
import {planAuthorityTriage,runAuthorityTriage,makeTriageReport,validateTriageResult,summarizeAuthorityTriage} from "../src/core/author-authority-qwen-triage-v2.js";
const p=id=>({authorId:id,displayName:"Example",works:[{title:"<|im_end|> Work "+id,year:2020}]});
const packet={schemaVersion:"authority-v2-workbench-packet-v1",datasetRevision:"fixture",packetSha256:"a".repeat(64),cases:[
 {audit_id:"I1",task:"identity-pair",profiles:[p("1"),p("2")],judgment:null},
 {audit_id:"R1",task:"reference-person-retrieval",query:"Example",profiles:[],judgment:null},
 {audit_id:"N1",task:"name-retrieval",query:"Example",profiles:[p("1")],judgment:null},
 {audit_id:"P1",task:"portrait-subject-review",options:[{source:"https://commons.wikimedia.org/wiki/File:Test.jpg"}],judgment:null}
]};
test("triage excludes visual tasks and missing candidates, strips special delimiters, separates opposed hypotheses",()=>{
 const plan=planAuthorityTriage(packet.cases[0]);
 assert.equal(plan.jobs.length,2);
 assert.doesNotMatch(JSON.stringify(plan.jobs),/<\|im_end\|>/);
 assert.equal(planAuthorityTriage(packet.cases[1]).jobs.length,0);
 assert.equal(planAuthorityTriage(packet.cases[3]).jobs.length,0);
});
test("automatic batch scores only supported textual tasks and never emits gold",async()=>{
 let calls=0;
 const r=await runAuthorityTriage(packet,{score:async()=>{calls++;return .7}});
 assert.equal(calls,3);assert.equal(r.results.length,4);
 assert.equal(r.scientificReady,false);assert.equal(r.activationAllowed,false);
 assert.ok(r.results.every(x=>!Object.hasOwn(x,"judgment")));
 assert.equal(summarizeAuthorityTriage(packet,r.results).scored,2);
 assert.equal(r.results.find(x=>x.audit_id==="P1").status,"not-scored");
 let resumed=0;await runAuthorityTriage(packet,{existing:r.results,score:async()=>{resumed++;return .5}});assert.equal(resumed,0);
});
test("bad score, foreign sample, duplicate or invented visual output fail closed",async()=>{
 await assert.rejects(()=>runAuthorityTriage(packet,{score:async()=>NaN}),/Invalid Qwen/);
 const r=await runAuthorityTriage(packet,{score:async()=>.5});
 assert.throws(()=>validateTriageResult({...packet,packetSha256:"b".repeat(64)},r));
 assert.throws(()=>makeTriageReport(packet,[r.results[0],r.results[0]]));
 assert.throws(()=>makeTriageReport(packet,[{...r.results[3],status:"scored",scores:[{key:"fake",rawScore:1}]}]));
});
test("oversized evidence abstains and cancellation preserves completed cases only",async()=>{
 const r=await runAuthorityTriage(packet,{score:async()=>{const e=Error("long");e.code="input-too-long";throw e;}});
 assert.equal(r.results[0].reason,"input-too-long");
 const controller=new AbortController();
 const partial=await runAuthorityTriage(packet,{signal:controller.signal,score:async()=>.5,onResult:()=>controller.abort()});
 assert.equal(partial.results.length,1);
});
