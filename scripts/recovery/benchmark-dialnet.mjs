import { performance } from "node:perf_hooks";
import { buildDialnetIndex } from "../../src/core/dialnet-index.js";
import { contrastDialnetRecord, resolveDialnetCandidates } from "../../src/core/dialnet-contrast.js";
import { planDialnetRecovery } from "../../src/core/dialnet-recovery.js";

const NOW=Date.parse("2026-11-30T15:00:00Z");
const w={id:"fixture:work",type:"journal-article",title:"Arte y negatividad en Adorno",authors:[{name:"Ana Pérez García"}],year:2020,journal:"Revista de Filosofía",doi:"10.1234/fixture"};
const url="https://dialnet.unirioja.es/servlet/articulo?codigo=123";
const r={provider:"dialnet",schema_version:1,status:"active",oai_id:"fixture:123",datestamp:"2026-11-29",record_url:url,record_url_candidates:[url],metadata:{title:[w.title],creator:["Pérez García, Ana"],date:["2020"],source:[w.journal],identifier:[w.doi]}};
const record=(metadata={},extra={})=>({...r,...extra,metadata:{...r.metadata,...metadata}});
const fixtures=[
 ["exact",w,r,"strong-candidate",true],
 ["no-doi",{...w,doi:null},record({identifier:[]}),"strong-candidate",true],
 ["accent-normalization",{...w,authors:[{name:"Ana Perez Garcia"}]},r,"strong-candidate",true],
 ["homonym",w,record({creator:["Luis Pérez García"]}),"contradictory",false],
 ["wrong-doi",w,record({identifier:["10.1234/other"]}),"contradictory",false],
 ["wrong-year",w,record({date:["1990"]}),"contradictory",false],
 ["wrong-title",w,record({title:["Introducción a la lógica modal"]}),"contradictory",false],
 ["initials",w,record({creator:["A. Pérez García"]}),"ambiguous",true],
 ["missing-author",w,record({creator:[]}),"ambiguous",true],
 ["translated-title",{...w,title:"Art and negativity in Adorno",titleVariants:[w.title]},r,"ambiguous",true],
 ["missing-source",{...w,doi:null},record({identifier:[],source:[]}),"ambiguous",true],
 ["generic",{...w,title:"Editorial",doi:null},record({title:["Editorial"],identifier:[]}),"ambiguous",false],
 ["deleted",w,record({}, {status:"deleted"}),"insufficient",false],
 ["bad-url",w,record({}, {record_url:"https://evil.example",record_url_candidates:["https://evil.example"]}),"ambiguous",true],
];
export function benchmarkDialnet({size=10000}={}){
 if(!Number.isInteger(size)||size<1||size>24999)throw new RangeError("Invalid synthetic size");
 let tp=0,fp=0,fn=0,tn=0,abstained=0;
 const cases=fixtures.map(([id,work,candidate,expected,label])=>{
  const got=contrastDialnetRecord(work,candidate).status;
  const positive=got==="strong-candidate";
  if(positive&&label)tp++;else if(positive)fp++;else if(label)fn++;else tn++;
  if(got==="ambiguous"||got==="insufficient")abstained++;
  return {id,expected,got,label,pass:got===expected};
 });
 const decoys=Array.from({length:size},(_,i)=>record({title:["Historia de la filosofía política moderna crítica y pensamiento social "+i],identifier:[]},{oai_id:"fixture:decoy:"+i}));
 const snapshot={provider:"dialnet",schemaVersion:1,id:"synthetic-v1",observedAt:"2026-11-29T15:00:00Z",complete:true,records:[r,...decoys]};
 const t0=performance.now(),index=buildDialnetIndex(snapshot),buildMs=performance.now()-t0;
 const query={...w,title:"Arte y negatividad en Adorno"};
 // All decoys share common words with this separate probe.
 const common={...w,title:"Historia de la filosofía política moderna crítica y pensamiento social 12",doi:null};
 const t1=performance.now(),result=index.lookup(query),commonResult=index.lookup(common),lookupMs=performance.now()-t1;
 const recovery=planDialnetRecovery(w,{snapshot:result,now:NOW});
 const duplicate=resolveDialnetCandidates(w,[r,{...r,oai_id:"fixture:another"}]);
 return {dataset:"synthetic-policy-regression-v1",cases,
  metrics:{tp,fp,fn,tn,abstained,precision:tp+fp?tp/(tp+fp):null,recall:tp+fn?tp/(tp+fn):null},
  index:{size:index.size,buildMs,lookupMs,candidates:result.records.length,complete:result.complete,
    commonQueryComplete:commonResult.complete,commonCandidates:commonResult.records.length},
  gates:{noFalsePositives:fp===0,allExpected:cases.every(c=>c.pass),exactRetrieved:result.complete&&result.records.some(x=>x.oai_id===r.oai_id),
   commonQueryAbstains:commonResult.complete===false,unreviewedNotPromoted:recovery.recordUrl===null,duplicateAbstains:duplicate.status==="ambiguous"}};
}
if(import.meta.url===new URL(process.argv[1]||"", "file://"+process.cwd()+"/").href){
 const report=benchmarkDialnet();
 console.log(JSON.stringify(report,null,2));
 if(!Object.values(report.gates).every(Boolean))process.exitCode=1;
}
