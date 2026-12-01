// Phase 10: local evaluation, not a publication or authorization gate by itself.
import { readFileSync, statSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { contrastDialnetRecord, MATCH_POLICY_VERSION } from "../../src/core/dialnet-contrast.js";

export const EVALUATION_POLICY="dialnet-evaluation-v1";
const MAX_CASES=10000;
const MAX_BYTES=32*1024*1024;
const strata=["exact","no-doi","author-variant","title-variant","same-topic","homonym","edition","conflicting-identifier","incomplete"];
const ratio=(a,b)=>b?a/b:null;
const hash=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
function validUrl(v){try{return new URL(v).protocol==="https:";}catch{return false;}}
function wilsonLower(success,n){
 if(!n)return null;
 const z=1.95996398454,p=success/n,z2=z*z;
 return (p+z2/(2*n)-z*Math.sqrt((p*(1-p)+z2/(4*n))/n))/(1+z2/n);
}
function counters(){return {tp:0,fp:0,tn:0,fn:0,abstained:0,total:0};}
function add(c,label,status){
 c.total++;
 const positive=status==="strong-candidate";
 if(label==="same")c[positive?"tp":"fn"]++;
 else c[positive?"fp":"tn"]++;
 if(status==="ambiguous"||status==="insufficient")c.abstained++;
}
function metrics(c){
 return {...c,precision:ratio(c.tp,c.tp+c.fp),recall:ratio(c.tp,c.tp+c.fn),
  falsePositiveRate:ratio(c.fp,c.fp+c.tn),abstentionRate:ratio(c.abstained,c.total),
  precisionLower95:wilsonLower(c.tp,c.tp+c.fp)};
}
function validateCase(c,kind){
 if(!c||typeof c.id!=="string"||!c.id||!strata.includes(c.stratum)||
    !["same","different"].includes(c.label)||!c.work||!c.candidate||
    !Array.isArray(c.sources)||c.sources.length<2||!c.sources.every(validUrl)||
    new Set(c.sources.map(u=>new URL(u).hostname)).size<2||
    typeof c.rationale!=="string"||!c.rationale.trim())throw new TypeError("Invalid labeled pair");
 if(kind==="reviewed-oai"){
  if(!hash(c.responseSha256)||!c.candidate.datestamp||!c.candidate.oai_id||
     !Array.isArray(c.reviewers)||c.reviewers.length!==2||
     !c.reviewers.every(x=>typeof x==="string"&&x.trim())||
     new Set(c.reviewers.map(x=>x.trim())).size!==2||
     c.independentAgreement!==true)
   throw new TypeError("Reviewed OAI pair lacks independent evidence");
 }
}
export function evaluateDialnet(dataset){
 if(!dataset||dataset.schemaVersion!==1||!["citation-pilot","reviewed-oai"].includes(dataset.kind)||
    !Array.isArray(dataset.cases)||!dataset.cases.length||dataset.cases.length>MAX_CASES)
   throw new TypeError("Invalid evaluation dataset");
 if(dataset.kind==="reviewed-oai"&&(!hash(dataset.manifestSha256)||dataset.split!=="holdout"))
   throw new TypeError("Independent holdout and manifest digest required");
 const all=counters(), groups=new Map(), ids=new Set(),pairs=new Set();
 const outcomes=[];
 for(const c of dataset.cases){
  validateCase(c,dataset.kind);
  const key=JSON.stringify([c.work.id,c.candidate.oai_id]);
  if(typeof c.work.id!=="string"||!c.work.id||typeof c.candidate.oai_id!=="string"||
     !c.candidate.oai_id||ids.has(c.id)||pairs.has(key))throw new TypeError("Duplicate pair or missing identity");
  ids.add(c.id);pairs.add(key);
  const result=contrastDialnetRecord(c.work,c.candidate);
  if(!groups.has(c.stratum))groups.set(c.stratum,counters());
  add(all,c.label,result.status);add(groups.get(c.stratum),c.label,result.status);
  outcomes.push({id:c.id,label:c.label,stratum:c.stratum,status:result.status,
   evidence:result.evidence,contradictions:result.contradictions});
 }
 const summary=metrics(all);
 const byStratum=Object.fromEntries([...groups].map(([key,value])=>[key,metrics(value)]));
 // Proposed conservative criteria; these are not rights, retrieval or deployment approval.
 const gates={reviewedOai:dataset.kind==="reviewed-oai",
  minPositive:all.tp+all.fn>=200,minNegative:all.tn+all.fp>=200,
  strataCoverage:strata.every(s=>(byStratum[s]?.total||0)>=10),
  noFalsePositive:all.fp===0,precisionLower95:summary.precisionLower95!==null&&summary.precisionLower95>=0.97,
  recall:summary.recall!==null&&summary.recall>=0.70};
 return {policy:EVALUATION_POLICY,matchPolicy:MATCH_POLICY_VERSION,kind:dataset.kind,
   manifestSha256:dataset.manifestSha256??null,metrics:summary,byStratum,outcomes,gates,
   pairwiseGatePassed:Object.values(gates).every(Boolean),productionApproved:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const input=process.argv[2];
 if(!input||statSync(input).size>MAX_BYTES)throw new Error("Provide a bounded local dataset JSON");
 const r=evaluateDialnet(JSON.parse(readFileSync(input,"utf8")));
 console.log(JSON.stringify(r,null,2));
 if(process.argv.includes("--require-gates")&&!r.pairwiseGatePassed)process.exitCode=1;
}
