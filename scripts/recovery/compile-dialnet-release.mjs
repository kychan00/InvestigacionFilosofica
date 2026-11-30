// Offline compiler for curated work packages; never uploads or edits activation config.
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,renameSync,rmSync,existsSync,statSync} from "node:fs";
import {createHash} from "node:crypto";
import {resolve,join,dirname} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {buildDialnetIndex} from "../../src/core/dialnet-index.js";
import {planDialnetRecovery} from "../../src/core/dialnet-recovery.js";
import {evaluateDialnet} from "./evaluate-dialnet.mjs";

const hash=b=>createHash("sha256").update(b).digest("hex");
const hex=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const MAX_BYTES=2*1024*1024;
const read=(p,max)=>{if(statSync(p).size>max)throw Error("Input size limit");return readFileSync(p);};
const parse=b=>JSON.parse(b.toString("utf8"));
const bytes=x=>Buffer.from(JSON.stringify(x)+"\n","utf8");
export function compileRelease({corpus,approval,evaluation,works,output,now=Date.now()}){
 if(approval?.publicationApproved!==true||approval?.retrievalAudited!==true||
    typeof approval.reviewReference!=="string"||!approval.reviewReference.trim()||
    !hex(approval.corpusSha256)||!hex(approval.evaluationSha256))throw Error("Publication and retrieval attestations required");
 const raw=read(join(corpus,"manifest.json"),4*1024*1024);
 if(hash(raw)!==approval.corpusSha256||hash(evaluation)!==approval.evaluationSha256)throw Error("Pinned evidence mismatch");
 const manifest=parse(raw),report=evaluateDialnet(parse(evaluation));
 if(!report.pairwiseGatePassed||report.manifestSha256!==approval.corpusSha256)throw Error("Independent evaluation gate not passed for corpus");
 if(manifest.provider!=="dialnet"||manifest.format!=="dialnet-local-corpus-v1"||
    manifest.scope?.completeSubmittedPages!==true||!Array.isArray(manifest.shards)||manifest.shards.length>10000||
    typeof manifest.id!=="string"||!manifest.id.startsWith("dialnet-"))throw Error("Invalid corpus");
 if(!Array.isArray(works)||!works.length||works.length>500||
   new Set(works.map(x=>x?.work?.id)).size!==works.length||
   works.some(x=>typeof x?.work?.id!=="string"||!x.work.id.trim()||x.work.id.length>512||!x.review))
   throw Error("Invalid curated work batch");
 const observedAt=manifest.provenance?.observedAt,observed=Date.parse(observedAt);
 if(!Number.isFinite(observed)||observed>now||now-observed>30*86400000)throw Error("Stale corpus");
 const info={provider:"dialnet",schemaVersion:1,id:manifest.id,observedAt,complete:true};
 const batches=works.map(x=>({work:x.work,review:x.review,records:[],complete:true}));
 let previous=null,active=0,deleted=0;
 // Scan every partition offline, never truncate an ambiguous candidate batch.
 for(let i=0;i<manifest.shards.length;i++){
  const d=manifest.shards[i],name="records-"+String(i).padStart(5,"0")+".json";
  if(d.file!==name||!hex(d.sha256))throw Error("Invalid shard descriptor");
  const b=read(join(corpus,name),MAX_BYTES);
  if(b.length!==d.bytes||hash(b)!==d.sha256)throw Error("Corpus shard integrity mismatch");
  const records=parse(b);
  if(!Array.isArray(records)||records.length!==d.records||records.length<1||records.length>1000)throw Error("Invalid shard count");
  for(const r of records){
   if(typeof r.oai_id!=="string"||!r.oai_id||previous!==null&&r.oai_id<=previous)throw Error("Duplicate or unsorted corpus");
   previous=r.oai_id;
   if(r.status==="active")active++;else if(r.status==="deleted")deleted++;else throw Error("Invalid record status");
  }
  const index=buildDialnetIndex({...info,records});
  for(const entry of batches){
   if(!entry.complete)continue;
   const result=index.lookup(entry.work);
   if(!result.complete||entry.records.length+result.records.length>200){entry.complete=false;entry.records=[];continue;}
   entry.records.push(...result.records);
  }
 }
 if(active!==manifest.counts?.active||deleted!==manifest.counts?.deleted)throw Error("Corpus count mismatch");
 const buckets=new Map();let skipped=0,accepted=0;
 for(const entry of batches){
  if(!entry.complete){skipped++;continue;}
  const p=planDialnetRecovery(entry.work,{snapshot:{...info,records:entry.records},reviews:[entry.review],allowReviewedLinks:true,now});
  if(p.status!=="reviewed-record"){skipped++;continue;}
  const key=hash(Buffer.from(entry.work.id)).slice(0,2);
  if(!buckets.has(key))buckets.set(key,[]);
  buckets.get(key).push({workId:entry.work.id,complete:true,records:entry.records,reviews:[entry.review]});accepted++;
 }
 if(!accepted)throw Error("No reviewed records eligible");
 const target=resolve(output),repo=resolve(dirname(fileURLToPath(import.meta.url)),"../..");
 if(target===repo||target.startsWith(repo+"/")||existsSync(target))throw Error("Output must be a new path outside repository");
 mkdirSync(dirname(target),{recursive:true});
 const stage=mkdtempSync(join(dirname(target),".dialnet-release-"));
 try{
  const descriptors={};
  for(const [key,entries] of [...buckets].sort(([a],[b])=>a.localeCompare(b))){
   const b=bytes({snapshotId:manifest.id,entries});
   if(entries.length>200||b.length>MAX_BYTES)throw Error("Bucket limit exceeded");
   writeFileSync(join(stage,"bucket-"+key+".json"),b);descriptors[key]=hash(b);
  }
  const m=bytes({schemaVersion:1,provider:"dialnet",format:"dialnet-reviewed-buckets-v1",snapshotId:manifest.id,
    corpusSha256:approval.corpusSha256,evaluationSha256:approval.evaluationSha256,observedAt,
    rightsApproved:true,retrievalAudited:true,pairwiseGatePassed:true,buckets:descriptors});
  writeFileSync(join(stage,"manifest.json"),m);
  if(existsSync(target))throw Error("Output appeared during compile");
  renameSync(stage,target);
  return {manifestSha256:hash(m),accepted,skipped,buckets:buckets.size,activation:"manual-review-required"};
 }finally{if(existsSync(stage))rmSync(stage,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [corpus,approval,evaluation,works,output]=process.argv.slice(2);
 if(!output)throw Error("Usage: compile-dialnet-release.mjs CORPUS APPROVAL EVALUATION WORKS OUTPUT");
 console.log(JSON.stringify(compileRelease({corpus,approval:parse(read(approval,256*1024)),evaluation:read(evaluation,32*1024*1024),works:parse(read(works,32*1024*1024)),output}),null,2));
}
