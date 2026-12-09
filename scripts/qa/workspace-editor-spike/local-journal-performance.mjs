// Manual, synthetic, no network. Measures application validation and JSON
// serialization through a memory transaction port, NOT IndexedDB I/O.
import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";
import {mkdir,writeFile} from "node:fs/promises";
import os from "node:os";
import {createLocalDraftJournal,createLocalDraftLifecycle,DRAFT_JOURNAL_BYTES} from "../../../js/workspace/application/local-draft-journal.js";
const scope={scopeKind:"personal"},payload=text=>({content:[{text}]});
const samples=25,warmup=5;
function stats(values){const sorted=[...values].sort((a,b)=>a-b),at=p=>sorted[Math.ceil(sorted.length*p)-1];return {p50Ms:at(.5),p95Ms:at(.95),maxMs:sorted.at(-1),samplesMs:values};}
async function scenario(entries,blocks,chars){
 let raw=null,seq=0;
 const port={async transact(uid,decide){assert.equal(uid,"benchmark");const {next,result}=decide(raw);raw=next;return result;}};
 const id=()=> "id-"+(++seq),life=createLocalDraftLifecycle({port,uid:"benchmark",isAuthorized:()=>true,allocateEpoch:id});
 const lease=await life.activate({confirmed:true});
 const journal=sessionId=>createLocalDraftJournal({port,uid:"benchmark",scope,sessionId,enabled:true,consentEpoch:lease.epoch,isAuthorized:()=>true,allocateVersionId:id,now:()=>10});
 const snapshot=(pageId,version)=>({schemaVersion:1,pageId,scope,blocks:Array.from({length:blocks},(_,i)=>({blockId:"b"+i,baseRevision:1,type:"paragraph",typeVersion:1,confirmed:payload("a".repeat(chars)),draft:payload(String(version)+" "+"b".repeat(chars)),operation:null,state:"dirty"}))});
 for(let i=0;i<entries-1;i++){const j=journal("seed-"+i);await j.save(snapshot("page-"+i,0));j.close();}
 const j=journal("active");let ack=await j.save(snapshot("active-page",0));
 const save=[],list=[],preview=[];
 for(let i=0;i<samples+warmup;i++){
  const candidate=snapshot("active-page",i+1);let t=performance.now();
  ack=await j.save(candidate,{expectedRevision:ack.revision,expectedVersionId:ack.versionId});const s=performance.now()-t;
  t=performance.now();const found=await j.list("active-page");const l=performance.now()-t;
  assert.equal(found.length,1);assert.equal(found[0].versionId,ack.versionId);assert.equal(found[0].evidence.drafts.length,blocks);
  t=performance.now();const plan=await life.preview({kind:"account"});const p=performance.now()-t;assert.equal(plan.plan.entries.length,entries);
  if(i>=warmup){save.push(s);list.push(l);preview.push(p);}
 }
 const bytes=Buffer.byteLength(raw,"utf8");assert.ok(bytes<=DRAFT_JOURNAL_BYTES);
 j.close();life.close();return {entries,blocksPerEntry:blocks,charsPerPayload:chars,bytes,save:stats(save),list:stats(list),preview:stats(preview)};
}
const report={kind:"journal-memory-port",node:process.version,platform:os.platform(),arch:os.arch(),cpu:os.cpus()[0]?.model??"unknown",warmup,samples,scenarios:[],gate:"NOT_APPROVED"};
for(const args of [[1,10,100],[1,150,100],[1,500,100],[50,20,200],[100,20,600]])report.scenarios.push(await scenario(...args));
await mkdir(new URL(".output/",import.meta.url),{recursive:true});
await writeFile(new URL(".output/local-journal-performance.json",import.meta.url),JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify(report,null,2));
