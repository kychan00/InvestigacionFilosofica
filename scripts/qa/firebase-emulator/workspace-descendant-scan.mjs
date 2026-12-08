// Read-only inventory algorithm for an isolated, already fenced emulator.
// The metadata port must enumerate missing parent references as well as live
// documents. A query returning only existing documents is NOT a valid port.
import {isAccountPurgeDescendantPath} from "../../../js/workspace/application/workspace-account-purge-plan.js";
import {workspaceDocumentPath} from "../../../js/workspace/application/firestore-record-codec.js";
import {repositoryFail as fail} from "../../../js/workspace/application/workspace-repository-contract.js";

const key=path=>JSON.stringify(path);
const segment=x=>typeof x==="string"&&x.length>0&&x!=="."&&x!==".."&&!x.includes("/")&&!/[\u0000-\u001f\u007f]/u.test(x);
const immediate=(path,parent)=>Array.isArray(path)&&path.length===parent.length+1&&path.every(segment)&&parent.every((v,i)=>path[i]===v);
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const UNKNOWN=Symbol("unknown descendant");

function children(value,parent,max){
 if(!Array.isArray(value))fail("INVALID","Enumeración de descendientes incompleta.");
 if(value.length>max)fail("LIMIT","Inventario excede el límite del laboratorio.");
 const seen=new Set();
 for(const p of value){
  if(!immediate(p,parent)||seen.has(key(p)))fail("INVALID","Enumeración fuera del padre o duplicada.");
  seen.add(key(p));
 }
 return value.map(p=>[...p]).sort((a,b)=>key(a)<key(b)?-1:key(a)>key(b)?1:0);
}

export function createFencedDescendantScanner({port,maxDocuments=5000,maxCollections=5000}={}){
 if(!port||typeof port.listCollections!=="function"||typeof port.listDocuments!=="function"||typeof port.exists!=="function"||
 !Number.isSafeInteger(maxDocuments)||maxDocuments<1||maxDocuments>5000||
 !Number.isSafeInteger(maxCollections)||maxCollections<1||maxCollections>5000)fail("INVALID","Puerto de inventario incompatible.");
 async function scan(uid,scope,limit){
  const root=workspaceDocumentPath(uid,scope??{scopeKind:"personal"},"wsPages","inventory").slice(0,scope===null?2:-2);
  if(!Number.isSafeInteger(limit)||limit<1||limit>50)fail("INVALID","Límite de lote inválido.");
  let documents=0,collections=0,totalExisting=0;
  const leaves=[];
  const allowed=p=>isAccountPurgeDescendantPath(p,uid)&&p.length>root.length&&root.every((v,i)=>p[i]===v);
  const allowedCollection=p=>allowed([...p,p.length===3&&p[2]==="workspace"?"personal":"inventory"]);
  async function walk(parent){
   let descendants=0;
   const cols=children(await port.listCollections(parent),parent,maxCollections-collections);
   collections+=cols.length;
   for(const col of cols){
    if(!allowedCollection(col))throw UNKNOWN;
    const refs=children(await port.listDocuments(col),col,maxDocuments-documents);
    documents+=refs.length;
    // An enumerated collection must contain at least one reference. A
    // disappearing collection invalidates the observation; never infer empty.
    if(!refs.length)fail("CONFLICT","El inventario cambió durante la lectura.");
    for(const path of refs){
     if(!allowed(path))throw UNKNOWN;
     const exists=await port.exists(path);
     if(typeof exists!=="boolean")fail("INVALID","Existencia no verificable.");
     // Traverse even when exists is false: missing project parents can
     // contain live notes, receipts or other allowed subcollections.
     const nested=await walk(path);
     if(!exists&&!nested)fail("CONFLICT","Referencia ausente sin descendencia verificable.");
     if(exists){
      totalExisting++;
      if(!nested&&leaves.length<limit)leaves.push({path,exists:true,descendantsEmpty:true});
     }
     descendants+=nested+(exists?1:0);
    }
   }
   return descendants;
  }
  try{await walk(root);}catch(error){
   if(error!==UNKNOWN)throw error;
   return {complete:false,unknownDescendants:true,leaves:[],hasMore:false};
  }
  // A full traversal (not merely the first 50 leaves) is required so
  // unknown paths discovered late cannot be silently missed.
  return {complete:true,unknownDescendants:false,leaves,hasMore:totalExisting>leaves.length};
 }
 return Object.freeze({
  async account(uid,{limit=50}={}){return freeze(await scan(uid,null,limit));},
  async scope(uid,scope,{limit=50}={}){
   const result=await scan(uid,scope,limit);
   return freeze({complete:result.complete,unknownDescendants:result.unknownDescendants,paths:result.leaves.map(x=>x.path),hasMore:result.hasMore});
  }
 });
}
