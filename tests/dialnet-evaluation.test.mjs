import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {evaluateDialnet} from "../scripts/recovery/evaluate-dialnet.mjs";
const pilot=JSON.parse(readFileSync(new URL("../tests/fixtures/dialnet-citation-pilot.json",import.meta.url),"utf8"));
test("citation pilot preserves known positives and negatives without granting deployment",()=>{
 const r=evaluateDialnet(pilot);
 assert.equal(r.metrics.total,4);
 assert.equal(r.metrics.fp,0);
 assert.equal(r.metrics.tp,1);
 assert.equal(r.metrics.fn,1);
 assert.equal(r.pairwiseGatePassed,false);
 assert.equal(r.productionApproved,false);
 assert.equal(r.outcomes.find(c=>c.id==="vilar-positive").status,"ambiguous");
});
test("duplicate pairs cannot inflate evaluation",()=>{
 assert.throws(()=>evaluateDialnet({...pilot,cases:[...pilot.cases,{...pilot.cases[0],id:"duplicate"}]}),/Duplicate/);
});
test("citation pilot cannot masquerade as independently reviewed OAI holdout",()=>{
 assert.throws(()=>evaluateDialnet({...pilot,kind:"reviewed-oai",split:"holdout",manifestSha256:"a".repeat(64)}),/independent evidence/);
});
test("source diversity and label are required",()=>{
 assert.throws(()=>evaluateDialnet({...pilot,cases:[{...pilot.cases[0],sources:["https://example.com/a","https://example.com/b"]}]}));
 assert.throws(()=>evaluateDialnet({...pilot,cases:[{...pilot.cases[0],label:"unknown"}]}));
});
