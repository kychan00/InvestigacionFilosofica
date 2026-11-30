import test from "node:test";
import assert from "node:assert/strict";
import {webcrypto,createHash} from "node:crypto";
import {createDialnetReleaseLoader,DIALNET_RELEASE,publicDialnetRelease} from "../src/core/dialnet-release.js";
import {compileRelease} from "../scripts/recovery/compile-dialnet-release.mjs";
import {dialnetReviewBinding,RECOVERY_POLICY} from "../src/core/dialnet-recovery.js";
import {MATCH_POLICY_VERSION} from "../src/core/dialnet-contrast.js";
const now=Date.parse("2026-11-30T15:00:00Z");
const work={id:"w:1",type:"article",title:"Arte y negatividad",authors:[{name:"Ana Pérez"}],year:2020,journal:"Revista"};
const url="https://dialnet.unirioja.es/servlet/articulo?codigo=123";
const record={schema_version:1,provider:"dialnet",status:"active",oai_id:"r:1",datestamp:"2026-11-29",record_url:url,record_url_candidates:[url],metadata:{title:[work.title],creator:["Pérez, Ana"],date:["2020"],source:["Revista"],identifier:[]}};
const id="dialnet-"+"a".repeat(64),observedAt="2026-11-29T15:00:00Z";
const review={policy:RECOVERY_POLICY,decision:"confirmed",workId:work.id,candidateId:record.oai_id,recordUrl:url,candidateDatestamp:record.datestamp,snapshotId:id,matchPolicy:MATCH_POLICY_VERSION,reviewer:"fixture",reviewedAt:"2026-11-30T14:00:00Z",...dialnetReviewBinding(work,record)};
const hash=x=>createHash("sha256").update(x).digest("hex");
const key=hash(work.id).slice(0,2);
function setup({tamper=false,manifestOverride={}}={}){
 const bucket=JSON.stringify({snapshotId:id,entries:[{workId:work.id,complete:true,records:[record],reviews:[review]}]});
 const m=JSON.stringify({schemaVersion:1,provider:"dialnet",format:"dialnet-reviewed-buckets-v1",snapshotId:id,
 corpusSha256:"a".repeat(64),evaluationSha256:"b".repeat(64),rightsApproved:true,retrievalAudited:true,pairwiseGatePassed:true,observedAt,
 buckets:{[key]:hash(bucket)},...manifestOverride});
 const calls=[];
 const loader=createDialnetReleaseLoader({config:{enabled:true,manifestSha256:hash(m)},crypto:webcrypto,clock:()=>now,
 fetcher:async u=>{calls.push(u);return new Response(u.endsWith("manifest.json")?m:tamper?"{}":bucket);}});
 return {loader,calls};
}
test("disabled default and invalid pin make no network calls",async()=>{
 assert.equal(DIALNET_RELEASE.enabled,false);
 assert.equal((await publicDialnetRelease.access(work)).recordUrl,null);
 const l=createDialnetReleaseLoader({config:{enabled:true,manifestSha256:"bad"},fetcher:()=>assert.fail("network")});
 assert.equal((await l.access(work)).recordUrl,null);
});
test("pinned release fetches one bucket and reuses cache",async()=>{
 const {loader,calls}=setup();
 assert.equal((await loader.access(work)).recordUrl,url);
 assert.equal((await loader.access(work)).recordUrl,url);
 assert.equal(calls.length,2);
 assert.ok(calls[1].endsWith("bucket-"+key+".json"));
});
test("integrity, rights and stale snapshot fail closed",async()=>{
 for(const opts of [{tamper:true},{manifestOverride:{rightsApproved:false}},{manifestOverride:{observedAt:"2020-01-01T00:00:00Z"}}]){
  const {loader}=setup(opts);
  assert.equal((await loader.access(work)).recordUrl,null);
 }
});
test("review revision is rechecked against current displayed work",async()=>{
 const {loader}=setup();
 assert.equal((await loader.access({...work,title:"Different title"})).recordUrl,null);
});
test("offline compiler refuses unapproved publication before reading corpus",()=>{
 assert.throws(()=>compileRelease({approval:{},corpus:"missing"}),/attestations/);
});

test("non-article documents retain public search but never fetch automatic recovery",async()=>{
 const {loader,calls}=setup();
 for(const type of ["book","book-chapter","thesis",undefined]){
  const r=await loader.access({...work,type});
  assert.ok(r.searchUrl);
  assert.equal(r.recordUrl,null);
 }
 assert.equal(calls.length,0);
});
