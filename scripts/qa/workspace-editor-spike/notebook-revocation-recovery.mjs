// Only QA candidate evidence, never authority to replay an edit.
const LIMIT=40*1024*1024;
// Leave bounded space for the envelope and its explicit incomplete marker.
const bytes=value=>new TextEncoder().encode(JSON.stringify(value)).length;
export function createNotebookRevocationRecovery(initial=null,{maxBytes=LIMIT}={}){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1024||maxBytes>LIMIT)throw TypeError("Invalid evidence budget");
 let recovered=initial,live=null,interrupted=false;
 return Object.freeze({
  observe(candidate){
   // A finished or explicitly discarded episode no longer needs recovery.
   if(candidate===null){live=null;interrupted=false;return;}
   try{
    if(!candidate||!["composition","rejected"].includes(candidate.source))throw Error("Invalid candidate");
    const json=JSON.stringify(candidate);
    if(typeof json!=="string")throw Error("Invalid candidate");
    const next=JSON.parse(json);
    if(bytes({previous:recovered,current:next,unavailable:false})>maxBytes-128)throw Error("Candidate too large");
    live=next;interrupted=false;
   }catch{
    // Retain the last complete candidate; mark the newer evidence incomplete.
    interrupted=true;
   }
  },
  capture(unsafe=false){
   if(live||interrupted||unsafe){
    const value={previous:recovered,current:live,unavailable:interrupted||(!live&&unsafe)};
    if(bytes(value)<=maxBytes)return value;
    const prior={previous:recovered,current:null,unavailable:true};
    if(bytes(prior)<=maxBytes)return prior;
    // A previously stored envelope may already consume the full old budget.
    // Keep its existing evidence and explicitly mark that recovery is incomplete.
    if(recovered&&typeof recovered==="object"&&!Array.isArray(recovered)){
     const marked={...recovered,unavailable:true};
     if(bytes(marked)<=maxBytes)return marked;
    }
    return {previous:null,current:null,unavailable:true};
   }
   return recovered;
  },
  get recovered(){return recovered;},
  discard(){recovered=null;}
 });
}
