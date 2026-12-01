import test from "node:test";
import assert from "node:assert/strict";
import {buildDialnetIndex} from "../src/core/dialnet-index.js";
import {createDialnetSession,publicDialnetSession} from "../src/core/dialnet-session.js";
import {dialnetReviewBinding,RECOVERY_POLICY} from "../src/core/dialnet-recovery.js";
import {MATCH_POLICY_VERSION} from "../src/core/dialnet-contrast.js";
const now=Date.parse("2026-11-30T15:00:00Z");
const work={id:"w:1",type:"article",title:"Arte y negatividad",authors:[{name:"Ana Pérez"}],year:2020,journal:"Revista",doi:"10.1234/x"};
const url="https://dialnet.unirioja.es/servlet/articulo?codigo=123";
const record={schema_version:1,provider:"dialnet",status:"active",oai_id:"r:1",datestamp:"2026-11-29",record_url:url,record_url_candidates:[url],metadata:{title:[work.title],creator:["Pérez, Ana"],date:["2020"],source:["Revista"],identifier:[]}};
const snapshot={provider:"dialnet",schemaVersion:1,complete:true,id:"fixture",observedAt:"2026-11-29T15:00:00Z",records:[record]};
const review={policy:RECOVERY_POLICY,decision:"confirmed",workId:work.id,candidateId:record.oai_id,recordUrl:url,candidateDatestamp:record.datestamp,snapshotId:snapshot.id,matchPolicy:MATCH_POLICY_VERSION,reviewer:"fixture",reviewedAt:"2026-11-30T14:00:00Z",...dialnetReviewBinding(work,record)};
test("index retrieves title candidates and isolates mutable input",()=>{
 const source=JSON.parse(JSON.stringify(snapshot));const index=buildDialnetIndex(source);
 source.records[0].metadata.title[0]="changed";
 const a=index.lookup(work);assert.equal(a.records.length,1);
 a.records[0].metadata.title[0]="changed";
 assert.equal(index.lookup(work).records[0].metadata.title[0],work.title);
});
test("DOI-only candidates are retained, deleted records ignored",()=>{
 const other={...record,oai_id:"r:2",metadata:{...record.metadata,title:["Different"],identifier:[work.doi]}};
 const deleted={...record,oai_id:"r:3",status:"deleted"};
 const index=buildDialnetIndex({...snapshot,records:[record,other,deleted]});
 assert.equal(index.lookup(work).records.length,2);
});
test("candidate overflow is incomplete, not a truncated unique match",()=>{
 const index=buildDialnetIndex({...snapshot,records:[record,{...record,oai_id:"r:2"}]},{maxCandidates:1});
 assert.deepEqual(index.lookup(work).records,[]);
 assert.equal(index.lookup(work).complete,false);
});
test("malformed and duplicate snapshots fail closed",()=>{
 for(const s of [{...snapshot,complete:false},{...snapshot,records:[record,record]}])
   assert.throws(()=>buildDialnetIndex(s));
 assert.throws(()=>buildDialnetIndex(snapshot,{maxPostings:1}));
});
test("default public session does not expose direct links",()=>{
 assert.equal(publicDialnetSession.access(work).recordUrl,null);
 assert.equal(publicDialnetSession.size,0);
 assert.equal(createDialnetSession({manifest:{enabled:true,snapshot,reviews:[review]}}).access(work).recordUrl,null);
});
test("reviewed links require approved manifest and are re-evaluated for expiry",()=>{
 let time=now;const s=createDialnetSession({manifest:{enabled:true,rightsApproved:true,snapshot,reviews:[review]},clock:()=>time});
 assert.equal(s.access(work).recordUrl,url);
 time+=31*86400000;
 assert.equal(s.access(work).recordUrl,null);
});
test("session cache bounded and clearable",()=>{
 const s=createDialnetSession({manifest:{enabled:true,rightsApproved:true,snapshot,reviews:[]},maxEntries:2,clock:()=>now});
 for(let i=0;i<5;i++)s.access({...work,id:"w:"+i,privateNotes:"not used"});
 assert.equal(s.size,2);s.clear();assert.equal(s.size,0);
});
