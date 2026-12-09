// Benchmark entry only, bundled by local-journal-indexeddb-performance.mjs.
import {openIndexedDraftJournalPort} from "../../../js/workspace/application/indexed-draft-journal-port.js";
import {createLocalDraftJournal,createLocalDraftLifecycle,DRAFT_JOURNAL_BYTES} from "../../../js/workspace/application/local-draft-journal.js";
const scope={scopeKind:"personal"},payload=text=>({content:[{text}]});
function check(value,message){if(!value)throw Error(message);}
const samples=25,warmup=5;
function stats(values){const sorted=[...values].sort((a,b)=>a-b),at=p=>sorted[Math.ceil(sorted.length*p)-1];return {p50Ms:at(.5),p95Ms:at(.95),maxMs:sorted.at(-1),samplesMs:values};}
const snapshot=(pageId,version,blocks,chars)=>({schemaVersion:1,pageId,scope,blocks:Array.from({length:blocks},(_,i)=>({blockId:"b"+i,baseRevision:1,type:"paragraph",typeVersion:1,confirmed:payload("a".repeat(chars)),draft:payload(String(version)+" "+"b".repeat(chars)),operation:null,state:"dirty"}))});
function setup(port,uid){
 const life=createLocalDraftLifecycle({port,uid,isAuthorized:()=>true});
 const journal=(sessionId,epoch,otherPort=port)=>createLocalDraftJournal({port:otherPort,uid,scope,sessionId,enabled:true,consentEpoch:epoch,isAuthorized:()=>true});
 return {life,journal};
}
async function scenario(port,entries,blocks,chars){
 const uid=crypto.randomUUID(),{life,journal}=setup(port,uid);
 const lease=await life.activate({confirmed:true});
 for(let i=0;i<entries-1;i++){const j=journal("seed-"+i,lease.epoch);await j.save(snapshot("page-"+i,0,blocks,chars));j.close();}
 const j=journal("active",lease.epoch);let ack=await j.save(snapshot("active-page",0,blocks,chars));
 const save=[],list=[],preview=[];
 for(let i=0;i<samples+warmup;i++){
  const candidate=snapshot("active-page",i+1,blocks,chars);let t=performance.now();
  ack=await j.save(candidate,{expectedRevision:ack.revision,expectedVersionId:ack.versionId});const s=performance.now()-t;
  t=performance.now();const found=await j.list("active-page");const l=performance.now()-t;
  check(found.length===1&&found[0].versionId===ack.versionId&&found[0].evidence.drafts.length===blocks,"Unexpected journal read");
  t=performance.now();const plan=await life.preview({kind:"account"});const p=performance.now()-t;check(plan.plan.entries.length===entries,"Unexpected manifest");
  if(i>=warmup){save.push(s);list.push(l);preview.push(p);}
 }
 const bytes=await port.transact(uid,raw=>({next:raw,result:new TextEncoder().encode(raw).length}));
 check(bytes<=DRAFT_JOURNAL_BYTES,"Quota exceeded");
 const review=await life.preview({kind:"account"});await life.finalize(review.plan,{choice:"purge",confirmed:true});j.close();life.close();
 return {entries,blocksPerEntry:blocks,charsPerPayload:chars,bytes,save:stats(save),list:stats(list),preview:stats(preview)};
}
async function checkTransactions(port){
 const second=await openIndexedDraftJournalPort(),uid=crypto.randomUUID(),{life,journal}=setup(port,uid);
 try{
  const lease=await life.activate({confirmed:true}),a=journal("race",lease.epoch),b=journal("race",lease.epoch,second);
  const first=await a.save(snapshot("p",0,1,100)),cas={expectedRevision:first.revision,expectedVersionId:first.versionId};
  const results=await Promise.allSettled([a.save(snapshot("p",1,1,100),cas),b.save(snapshot("p",2,1,100),cas)]);
  check(results.filter(r=>r.status==="fulfilled").length===1&&results.filter(r=>r.status==="rejected"&&r.reason?.code==="CONFLICT").length===1,"CAS race not serialized");
  const original=await a.list("p");
  let aborted=false;try{await second.transact(uid,()=>{throw Error("abort fixture");});}catch(e){aborted=e.message==="abort fixture";}
  check(aborted,"Expected transaction abort");
  check(JSON.stringify(await a.list("p"))===JSON.stringify(original),"Abort changed account");
  const review=await life.preview({kind:"account"});await life.finalize(review.plan,{choice:"purge",confirmed:true});
  let revoked=false;try{await b.save(snapshot("p",3,1,100));}catch(e){revoked=e.code==="READ_ONLY";}
  check(revoked,"Revoked connection wrote");
  a.close();b.close();return {concurrentCAS:true,abortPreservesAccount:true,revokedConnectionDenied:true};
 }finally{life.close();second.close();}
}
globalThis.runJournalBenchmark=async()=>{
 const port=await openIndexedDraftJournalPort();
 try{
  const transactions=await checkTransactions(port),scenarios=[];
  for(const args of [[1,10,100],[1,150,100],[1,500,100],[50,20,200],[100,20,600]])scenarios.push(await scenario(port,...args));
  return {kind:"journal-indexeddb-port",warmup,samples,transactions,scenarios,gate:"NOT_APPROVED"};
 }finally{port.close();}
};
