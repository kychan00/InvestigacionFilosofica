import test from "node:test";
import assert from "node:assert/strict";
import {planDialnetRecovery as plan,dialnetReviewBinding,RECOVERY_POLICY} from "../src/core/dialnet-recovery.js";
import {MATCH_POLICY_VERSION} from "../src/core/dialnet-contrast.js";

const now=Date.parse("2026-11-30T15:00:00Z"), observedAt="2026-11-29T15:00:00Z";
const work={id:"work:1",type:"journal-article",title:"Arte y negatividad en Adorno",authors:[{name:"Ana Pérez"}],year:2020,journal:"Revista de Filosofía",doi:"10.1234/example"};
const url="https://dialnet.unirioja.es/servlet/articulo?codigo=123";
const record={provider:"dialnet",schema_version:1,status:"active",oai_id:"fixture:123",datestamp:"2026-11-28",record_url:url,record_url_candidates:[url],metadata:{title:[work.title],creator:["Pérez, Ana"],date:["2020"],source:[work.journal],identifier:[]}};
const snapshot={provider:"dialnet",schemaVersion:1,id:"fixture-v1",observedAt,complete:true,records:[record]};
const review={policy:RECOVERY_POLICY,decision:"confirmed",workId:work.id,candidateId:record.oai_id,recordUrl:url,candidateDatestamp:record.datestamp,snapshotId:snapshot.id,matchPolicy:MATCH_POLICY_VERSION,reviewer:"fixture-reviewer",reviewedAt:"2026-11-30T14:00:00Z",...dialnetReviewBinding(work,record)};
const opts={snapshot,now};
const health={provider:"doi.org",policy:"doi-health-v1",doi:work.doi,state:"not-found-observed",http_status:404,handle_code:100,observed_at:"2026-11-30T14:00:00Z"};

test("missing or broken DOI does not bypass identity verification",()=>{
 const r=plan(work,{...opts,doiObservation:health});
 assert.equal(r.doiHealth.state,"not-found-observed");
 assert.equal(r.status,"strong-candidate");
 assert.equal(r.recordUrl,null);
 assert.equal(r.fullText,"unknown");
 assert.equal(plan({...work,doi:null},opts).doiHealth.state,"missing");
});
test("health evidence must refer to current DOI, correct protocol and date",()=>{
 for(const h of [{...health,doi:"10.1234/other"},{...health,handle_code:1},{...health,observed_at:"2026-11-20T00:00:00Z"},{...health,observed_at:"2026-12-01T00:00:00Z"}]){
   assert.equal(plan(work,{...opts,doiObservation:h}).doiHealth.state,"unchecked");
 }
});
test("registered DOI is independent of availability of full text",()=>{
 const r=plan(work,{...opts,doiObservation:{...health,state:"registered",http_status:200,handle_code:1}});
 assert.equal(r.doiHealth.state,"registered");
 assert.equal(r.fullText,"unknown");
 assert.equal(r.publisherAccess,"unchecked");
});
test("partial, stale, malformed or oversized snapshots fall back to search",()=>{
 for(const s of [null,{...snapshot,complete:false},{...snapshot,observedAt:"2026-01-01T00:00:00Z"},{...snapshot,records:Array(201).fill(record)},{...snapshot,schemaVersion:2}]){
   const r=plan(work,{snapshot:s,now});
   assert.equal(r.status,"search-only");
   assert.ok(r.searchUrl);
   assert.equal(r.recordUrl,null);
 }
});
test("ambiguity and duplicate IDs prevent link promotion",()=>{
 const other={...record,oai_id:"fixture:456",record_url:url.replace("123","456"),record_url_candidates:[url.replace("123","456")]};
 for(const records of [[record,other],[record,record]]){
   const r=plan(work,{snapshot:{...snapshot,records},now,allowReviewedLinks:true,reviews:[review]});
   assert.equal(r.status,"ambiguous");
   assert.equal(r.recordUrl,null);
 }
});
test("direct record link requires explicit enablement and matching curated review",()=>{
 assert.equal(plan(work,{...opts,reviews:[review]}).recordUrl,null);
 const r=plan(work,{...opts,reviews:[review],allowReviewedLinks:true});
 assert.equal(r.status,"reviewed-record");
 assert.equal(r.recordUrl,url);
 assert.equal(r.fullText,"unknown");
});
test("stale or inconsistent review cannot enable direct links",()=>{
 for(const rev of [{...review,decision:"rejected"},{...review,candidateDatestamp:"2026-01-01"},{...review,snapshotId:"other"},{...review,workId:"work:2"},{...review,reviewedAt:"2026-10-01T00:00:00Z"},{...review,recordUrl:"https://evil.example"},{...review,matchPolicy:"old"}]){
   assert.equal(plan(work,{...opts,reviews:[rev],allowReviewedLinks:true}).recordUrl,null);
 }
 assert.equal(plan(work,{...opts,reviews:[review,review],allowReviewedLinks:true}).recordUrl,null);
});
test("metadata revisions invalidate previous review even with same IDs and datestamp",()=>{
 const changed={...work,journal:"Revista diferente"};
 assert.equal(plan(changed,{...opts,reviews:[review],allowReviewedLinks:true}).recordUrl,null);
 const rec={...record,metadata:{...record.metadata,title:[work.title,"Another title"]}};
 assert.equal(plan(work,{...opts,snapshot:{...snapshot,records:[rec]},reviews:[review],allowReviewedLinks:true}).recordUrl,null);
});
test("contradictory and deleted records never promoted",()=>{
 for(const rec of [{...record,status:"deleted"},{...record,metadata:{...record.metadata,identifier:["10.1234/different"]}}]){
   assert.equal(plan(work,{...opts,snapshot:{...snapshot,records:[rec]},reviews:[review],allowReviewedLinks:true}).recordUrl,null);
 }
});
test("not an article and immutable inputs",()=>{
 const before=JSON.stringify([work,snapshot,review,health]);
 for(const type of ["book","book-chapter","thesis","preprint","unknown",undefined]){
   const r=plan({...work,type},{...opts,reviews:[review],allowReviewedLinks:true});
   assert.equal(r.status,"search-only");
   assert.ok(r.searchUrl);
   assert.equal(r.recordUrl,null);
   assert.deepEqual(r.evaluations,[]);
 }
 plan(work,{...opts,reviews:[review],doiObservation:health,allowReviewedLinks:true});
 assert.equal(JSON.stringify([work,snapshot,review,health]),before);
});
