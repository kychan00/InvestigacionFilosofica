// Only QA candidate evidence, never authority to replay an edit.
const LIMIT=40*1024*1024;
export function createNotebookRevocationRecovery(initial=null){
 let recovered=initial,live=null,interrupted=false;
 return Object.freeze({
  observe(candidate){
   if(candidate===null){live=null;return;}
   try{
    if(!candidate||!["composition","rejected"].includes(candidate.source))throw Error("Invalid candidate");
    const json=JSON.stringify(candidate);
    if(typeof json!=="string"||new TextEncoder().encode(json).length+new TextEncoder().encode(JSON.stringify(recovered)).length>LIMIT-1024)throw Error("Candidate too large");
    live=JSON.parse(json);interrupted=false;
   }catch{live=null;interrupted=true;}
  },
  capture(unsafe=false){
   if(live||interrupted||unsafe){
    const value={previous:recovered,current:live,unavailable:interrupted||(!live&&unsafe)};
    if(new TextEncoder().encode(JSON.stringify(value)).length<=LIMIT)return value;
    return recovered??{previous:null,current:null,unavailable:true};
   }
   return recovered;
  },
  get recovered(){return recovered;},
  discard(){recovered=null;}
 });
}
