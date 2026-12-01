import {AUTHORITY_QWEN_PROTOCOL} from "../ai/qwen3-authority-audit-contract.js";
import {QWEN3_BROWSER_Q8_CONTRACT} from "../ai/qwen3-browser-q8-contract.js";
export const TRIAGE_SCHEMA="authority-v2-qwen-triage-v1";
const arr=v=>Array.isArray(v)?v:[];
// Prevent role/control delimiters in corpus titles from entering the prompt.
// Length bounds are applied before tokenization; the runtime rejects overflow.
const clean=(v,n=160)=>String(v??"").replace(/<\|[^>]*\|>/g," ").replace(/[<>\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,n);
const name=p=>clean(p?.displayName||p?.name);
function profile(p){
 const works=arr(p?.works).slice(0,4).map(w=>({
  title:clean(w.title,100),year:Number.isInteger(w.year)?w.year:null,
  coauthors:arr(w.coauthors).slice(0,3).map(a=>clean(a.name,55)).filter(Boolean)
 }));
 return {name:name(p),observedNames:arr(p?.observedNames).slice(0,3).map(n=>clean(n,80)),orcids:arr(p?.orcids).slice(0,2).map(x=>clean(x,50)),years:p?.activeYears?{min:clean(p.activeYears.min,10),max:clean(p.activeYears.max,10)}:null,works};
}
function record(query,metadata){
 return {query,title:"Bibliographic evidence (unverified snapshot observations)",authors:[],year:null,document_language:null,abstract:JSON.stringify(metadata)};
}
const job=(key,query,metadata)=>({key,record:record(query,metadata)});
export function planAuthorityTriage(c){
 const base={audit_id:c.audit_id,task:c.task,jobs:[],limitations:["snapshot-metadata-is-not-independent-documentary-proof"]};
 if(c.task==="portrait-subject-review")return {...base,reason:"visual-task-not-supported-by-text-reranker"};
 const profiles=arr(c.profiles);
 if(c.task==="identity-pair"){
  if(profiles.length!==2||profiles.some(p=>!name(p)||!arr(p.works).length))return {...base,reason:"insufficient-profile-evidence"};
  const data={profileA:profile(profiles[0]),profileB:profile(profiles[1])};
  return {...base,jobs:[
   job("same-textual-support","Do the supplied profiles contain specific shared bibliographic or identifier observations supporting the hypothesis that A and B refer to the same person, beyond their names?",data),
   job("different-textual-support","Do the supplied profiles contain specific incompatible bibliographic or identifier observations supporting the hypothesis that A and B refer to different people, rather than missing information?",data)
  ]};
 }
 if(c.task==="name-retrieval"||c.task==="reference-person-retrieval"){
  if(!profiles.length)return {...base,reason:"no-presented-candidates"};
  if(!clean(c.query))return {...base,reason:"missing-query"};
  return {...base,limitations:[...base.limitations,"nominal-alignment-only","external-reference-content-not-ingested",...(arr(c.unsampledCandidateIds).length?["incomplete-candidate-window"]:[])],jobs:profiles.slice(0,3).map((p,i)=>job("candidate-"+(i+1),"Does the observed profile name or observed name variant align with the supplied query string? Do not infer personal identity.",{query:clean(c.query),profileName:name(p),observedNames:arr(p.observedNames).slice(0,4).map(n=>clean(n,80))}))};
 }
 if(c.task==="contribution-role-review"){
  if(!name(c.target)||!c.work?.title)return {...base,reason:"insufficient-work-evidence"};
  const data={target:profile(c.target),work:{title:clean(c.work.title,180),year:Number.isInteger(c.work.year)?c.work.year:null,coauthors:arr(c.work.coauthors).slice(0,6).map(a=>clean(a.name,65)).filter(Boolean),observedPosition:clean(c.work.authorPosition,30)},observedProfile:profile(c.snapshotMembership?.observedProfile),membership:"Unverified snapshot assertion, not a publisher creator statement"};
  return {...base,limitations:[...base.limitations,"no-independent-publisher-role-statement"],jobs:[
   job("participation-textual-support","Does the supplied metadata contain an explicit observed link supporting participation of the target profile in the specified work? Do not infer the role from its topic or title.",data),
   job("conflicting-textual-support","Does the supplied metadata contain an explicit conflicting creator observation concerning the target and the work? Another person on a work can be a coauthor; absence alone is not a conflict.",data)
  ]};
 }
 return {...base,reason:"unsupported-task"};
}
export function triageModelBinding(){
 return {protocol:AUTHORITY_QWEN_PROTOCOL,modelId:QWEN3_BROWSER_Q8_CONTRACT.modelId,revision:QWEN3_BROWSER_Q8_CONTRACT.revision,dtype:QWEN3_BROWSER_Q8_CONTRACT.dtype,device:QWEN3_BROWSER_Q8_CONTRACT.device,maxLength:QWEN3_BROWSER_Q8_CONTRACT.maxLength};
}
export function validateTriagePacket(packet){
 if(packet?.schemaVersion!=="authority-v2-workbench-packet-v1"||!packet.datasetRevision||!(/^[a-f0-9]{64}$/i.test(packet.packetSha256||""))||!Array.isArray(packet.cases)||!packet.cases.length||packet.cases.length>1000)throw Error("Invalid review packet");
 if(new Set(packet.cases.map(c=>c.audit_id)).size!==packet.cases.length||packet.cases.some(c=>typeof c.audit_id!=="string"||c.judgment!==null))throw Error("Duplicate or already judged cases");
 return packet;
}
const bindingEqual=(a,b)=>Object.keys(b).every(k=>a?.[k]===b[k])&&Object.keys(a||{}).length===Object.keys(b).length;
export function validateTriageResult(packet,report){
 validateTriagePacket(packet);
 if(report?.schemaVersion!==TRIAGE_SCHEMA||report.packetSha256!==packet.packetSha256||report.datasetRevision!==packet.datasetRevision||!bindingEqual(report.model,triageModelBinding())||report.scientificReady!==false||report.activationAllowed!==false||!Array.isArray(report.results))throw Error("Triage report is not bound to this packet/model");
 const byId=new Map(packet.cases.map(c=>[c.audit_id,c])),seen=new Set();
 for(const r of report.results){
  const c=byId.get(r.audit_id);
  if(!c||seen.has(r.audit_id)||r.task!==c.task)throw Error("Unknown or duplicate triage result");
  seen.add(r.audit_id);
  const plan=planAuthorityTriage(c);
  if(!Array.isArray(r.scores)||r.judgment!==undefined||r.gold!==undefined)throw Error("Invalid triage score record");
  if(!plan.jobs.length){
   if(r.status!=="not-scored"||r.reason!==plan.reason||r.scores.length)throw Error("Unsupported case cannot have a score");
  }else if(r.status==="scored"){
   if(r.scores.length!==plan.jobs.length||r.scores.some((s,i)=>s.key!==plan.jobs[i].key||typeof s.rawScore!=="number"||!Number.isFinite(s.rawScore)||s.rawScore<0||s.rawScore>1))throw Error("Invalid or missing model scores");
  }else if(r.status==="not-scored"){
   if(r.reason!=="input-too-long"||r.scores.length)throw Error("Invalid abstention");
  }else throw Error("Unknown triage state");
 }
 return report.results;
}
export function makeTriageReport(packet,results){
 const report={schemaVersion:TRIAGE_SCHEMA,packetSha256:packet.packetSha256,datasetRevision:packet.datasetRevision,model:triageModelBinding(),scientificReady:false,activationAllowed:false,results};
 validateTriageResult(packet,report);
 return report;
}
export async function runAuthorityTriage(packet,{score,existing=[],signal,onResult=()=>{}}={}){
 validateTriagePacket(packet);makeTriageReport(packet,existing);
 const results=[...existing],done=new Set(existing.map(r=>r.audit_id));
 if(typeof score!=="function")throw Error("A real Qwen scorer is required");
 for(const c of packet.cases){
  if(signal?.aborted)break;
  if(done.has(c.audit_id))continue;
  const plan=planAuthorityTriage(c);
  let r={audit_id:c.audit_id,task:c.task,limitations:plan.limitations,scores:[]};
  if(!plan.jobs.length)r={...r,status:"not-scored",reason:plan.reason};
  else{
   try{
    for(const j of plan.jobs){
     if(signal?.aborted)throw new DOMException("Cancelled","AbortError");
     const rawScore=await score(j.record,{signal});
     if(typeof rawScore!=="number"||!Number.isFinite(rawScore)||rawScore<0||rawScore>1)throw Error("Invalid Qwen raw score");
     r.scores.push({key:j.key,rawScore});
    }
    if(signal?.aborted)break;
    r.status="scored";
   }catch(error){
    if(signal?.aborted||error?.name==="AbortError")break;
    if(error?.code!=="input-too-long")throw error;
    r={...r,status:"not-scored",reason:"input-too-long",scores:[]};
   }
  }
  results.push(r);onResult(r,results.length);
 }
 return makeTriageReport(packet,results);
}
export function summarizeAuthorityTriage(packet,results){
 const byTask={};for(const c of packet.cases)(byTask[c.task]??={total:0,scored:0,notScored:0}).total++;
 for(const r of results){const t=byTask[r.task];if(r.status==="scored")t.scored++;else t.notScored++;}
 return {total:packet.cases.length,processed:results.length,scored:results.filter(r=>r.status==="scored").length,notScored:results.filter(r=>r.status==="not-scored").length,byTask};
}
