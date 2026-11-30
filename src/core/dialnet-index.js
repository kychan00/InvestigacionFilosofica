// Bounded in-memory index for an explicitly supplied, authorized metadata snapshot.
// Complete means complete against this loaded index, not against all of Dialnet.
import { normalizeText } from "./parser.js";
const norm=v=>typeof v==="string"?normalizeText(v).replace(/-/g," ").replace(/\s+/g," ").trim():"";
const arr=v=>Array.isArray(v)?v:[];
const doi=v=>typeof v==="string"?v.trim().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i,"").toLowerCase():"";
const doiKey=v=>/^10\.\d{4,9}\/[^\s?#]+$/u.test(doi(v))?doi(v):"";
function keys(titles, identifiers){
  const out=new Set();
  for(const t of titles) for(const token of norm(t).split(" ")) if(token) out.add("t:"+token);
  for(const id of identifiers){const key=doiKey(id);if(key)out.add("d:"+key);}
  return out;
}
export function buildDialnetIndex(snapshot,{maxRecords=25000,maxPostings=500000,maxCandidates=200}={}){
  if(![maxRecords,maxPostings,maxCandidates].every(x=>Number.isSafeInteger(x)&&x>0)||maxCandidates>200)
    throw new TypeError("Invalid index limits");
  if(snapshot?.provider!=="dialnet"||snapshot.schemaVersion!==1||snapshot.complete!==true||
    typeof snapshot.id!=="string"||!snapshot.id.trim()||typeof snapshot.observedAt!=="string"||
    !Array.isArray(snapshot.records)||snapshot.records.length>maxRecords) throw new TypeError("Invalid snapshot");
  const records=new Map(), postings=new Map(), seen=new Set();
  let count=0;
  // Clone JSON input: later mutation by the caller must not modify the index.
  for(const r of JSON.parse(JSON.stringify(snapshot.records))){
    if(r?.schema_version!==1||r.provider!=="dialnet"||typeof r.oai_id!=="string"||
       !r.oai_id.trim()||seen.has(r.oai_id)||!["active","deleted"].includes(r.status))
      throw new TypeError("Invalid or duplicate record");
    seen.add(r.oai_id);
    if(r.status==="deleted")continue;
    if(!r.metadata||!Array.isArray(r.metadata.title)||!Array.isArray(r.metadata.identifier))
      throw new TypeError("Invalid metadata");
    records.set(r.oai_id,r);
    for(const key of keys(r.metadata.title,r.metadata.identifier)){
      if(++count>maxPostings)throw new RangeError("Index posting budget exceeded");
      if(!postings.has(key))postings.set(key,new Set());
      postings.get(key).add(r.oai_id);
    }
  }
  const info={provider:"dialnet",schemaVersion:1,id:snapshot.id,observedAt:snapshot.observedAt};
  return Object.freeze({size:records.size, lookup(work){
    const found=new Set();
    const titles=[work?.title,...arr(work?.titleVariants).map(v=>typeof v==="string"?v:v?.title)];
    for(const key of keys(titles,[work?.doi])){
      for(const id of postings.get(key)||[]){
        found.add(id);
        if(found.size>maxCandidates)return {...info,complete:false,records:[]};
      }
    }
    return {...info,complete:true,records:JSON.parse(JSON.stringify([...found].sort().map(id=>records.get(id))))};
  }});
}
