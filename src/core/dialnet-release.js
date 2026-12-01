// First-party, integrity-pinned, selective recovery packages. Disabled by default.
import { planDialnetRecovery } from "./dialnet-recovery.js?v=20261130-all-types-v1";
import { buildDialnetSearchUrl, isDialnetRecoveryArticle } from "./dialnet-search.js?v=20261130-all-types-v1";

const HEX=/^[a-f0-9]{64}$/;
const ROOT=new URL("../../data/dialnet-recovery/",import.meta.url);
const MAX_BYTES=2*1024*1024, MAX_CACHE=8, MAX_ENTRIES=200;
const fallback=work=>({status:"search-only",searchUrl:buildDialnetSearchUrl(work),recordUrl:null});
export const DIALNET_RELEASE=Object.freeze({enabled:false,manifestSha256:null});
const validHash=v=>typeof v==="string"&&HEX.test(v);
async function sha(bytes,crypto){
 const hash=await crypto.subtle.digest("SHA-256",bytes);
 return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("");
}
async function verifiedJson(name,expected,fetcher,crypto,root){
 if(!validHash(expected)||!(/^(manifest|bucket-[a-f0-9]{2})\.json$/.test(name)))throw Error("Invalid release path");
 const url=new URL(name,root);
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),5000);
 try{
  const r=await fetcher(url.href,{signal:controller.signal,redirect:"error",credentials:"omit",cache:"no-cache"});
  if(!r.ok||!r.body||r.redirected)throw Error("Release unavailable");
  const reader=r.body.getReader(),parts=[];let size=0;
  try{
   for(;;){
    const {done,value}=await reader.read();if(done)break;
    size+=value.byteLength;if(size>MAX_BYTES){await reader.cancel();throw Error("Release size limit");}
    parts.push(value);
   }
  }finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let offset=0;
  for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
  if(await sha(bytes,crypto)!==expected)throw Error("Release integrity mismatch");
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
 }finally{clearTimeout(timer);}
}
function manifestValid(m){
 return m?.schemaVersion===1&&m.provider==="dialnet"&&m.format==="dialnet-reviewed-buckets-v1"&&
 typeof m.snapshotId==="string"&&m.snapshotId.startsWith("dialnet-")&&
 validHash(m.corpusSha256)&&validHash(m.evaluationSha256)&&
 m.rightsApproved===true&&m.retrievalAudited===true&&m.pairwiseGatePassed===true&&
 typeof m.observedAt==="string"&&m.buckets&&typeof m.buckets==="object"&&!Array.isArray(m.buckets)&&
 Object.entries(m.buckets).length<=256&&Object.entries(m.buckets).every(([k,v])=>/^[a-f0-9]{2}$/.test(k)&&validHash(v));
}
export function createDialnetReleaseLoader({config=DIALNET_RELEASE,fetcher=globalThis.fetch,
 crypto=globalThis.crypto,root=ROOT,clock=Date.now}={}){
 const enabled=config?.enabled===true&&validHash(config.manifestSha256)&&typeof fetcher==="function"&&Boolean(crypto?.subtle);
 const pin=config?.manifestSha256;
 let manifestPromise=null;const cache=new Map();
 async function manifest(){
  if(!manifestPromise)manifestPromise=verifiedJson("manifest.json",pin,fetcher,crypto,root)
   .then(m=>{if(!manifestValid(m))throw Error("Invalid release manifest");return m;})
   .catch(e=>{manifestPromise=null;throw e;});
  return manifestPromise;
 }
 async function bucket(m,key){
  if(cache.has(key)){const p=cache.get(key);cache.delete(key);cache.set(key,p);return p;}
  const p=verifiedJson("bucket-"+key+".json",m.buckets[key],fetcher,crypto,root).then(b=>{
   if(b?.snapshotId!==m.snapshotId||!Array.isArray(b.entries)||b.entries.length>MAX_ENTRIES||
    new Set(b.entries.map(e=>e?.workId)).size!==b.entries.length)throw Error("Invalid recovery bucket");
   return b;
  }).catch(e=>{if(cache.get(key)===p)cache.delete(key);throw e;});
  cache.set(key,p);while(cache.size>MAX_CACHE)cache.delete(cache.keys().next().value);
  return p;
 }
 return Object.freeze({enabled,async access(work){
  const safe=fallback(work);
  if(!enabled||!safe.searchUrl||!isDialnetRecoveryArticle(work)||typeof work?.id!=="string"||!work.id.trim()||work.id.length>512)return safe;
  try{
   const m=await manifest(),now=clock(),observed=Date.parse(m.observedAt);
   if(!Number.isFinite(observed)||observed>now||now-observed>30*86400000)return safe;
   const key=(await sha(new TextEncoder().encode(work.id),crypto)).slice(0,2);
   if(!Object.hasOwn(m.buckets,key))return safe;
   const b=await bucket(m,key),entry=b.entries.find(e=>e?.workId===work.id);
   if(!entry||entry.complete!==true||!Array.isArray(entry.records)||entry.records.length>200||
    !Array.isArray(entry.reviews)||entry.reviews.length!==1)return safe;
   const p=planDialnetRecovery(work,{snapshot:{provider:"dialnet",schemaVersion:1,id:m.snapshotId,
    observedAt:m.observedAt,complete:true,records:entry.records},reviews:entry.reviews,allowReviewedLinks:true,now:clock()});
   return p.status==="reviewed-record"?{status:p.status,recordUrl:p.recordUrl,searchUrl:p.searchUrl}:safe;
  }catch{return safe;}
 },clear(){cache.clear();manifestPromise=null;}});
}
export const publicDialnetRelease=createDialnetReleaseLoader();
