import {workspaceDocumentPath} from "./firestore-record-codec.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";
const exact=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const rev=n=>Number.isSafeInteger(n)&&n>=1;
const digestOk=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const treeKinds=["template","freePage","pageMove","pageMetadata"],structureKinds=["blockMove","complex","basicStructure"];
const kinds=[...treeKinds,...structureKinds,"restoreCheckpoint","save","named"];
// Separate from the client codec allowlist. Only a trusted executor may
// create/read this proposed collection; candidate rules deny it.
export function operationReceiptPath(uid,scope,operationId){
 const path=workspaceDocumentPath(uid,scope,"wsPages",operationId);
 return Object.freeze([...path.slice(0,-2),"wsOperations",operationId]);
}
export async function fingerprintOperation({actor,request,digest}){
 if(typeof digest!=="function")fail("INVALID","Función de huella confiable requerida.");
 operationReceiptPath(actor.uid,request.scope,request.operation.operationId);
 // Domain separation includes actor and scope; hash excludes credential.
 const bytes=JSON.stringify(stable({protocol:"workspace-operation-v1",uid:actor.uid,request}));
 const value=await digest(bytes);
 if(!digestOk(value))fail("INVALID","Huella de operación inválida.");
 return value;
}
function summaryFields(request){
 return ["status","synthetic","operationId","kind","pageId","writeCount","noOp",
 ...(treeKinds.includes(request.kind)?["treeRevision","changedPages","changedBlocks"]:["restoreCheckpoint","named"].includes(request.kind)?["blockId","blockRevision","checkpointId"]:request.kind==="save"?["blockId","blockRevision"]:["structureRevision","changedBlocks"])];
}
function vector(v,scope){
 if(!Array.isArray(v)||v.length>16||new Set(v.map(x=>x?.id)).size!==v.length)fail("INVALID","Vector de recibo incompatible.");
 for(const x of v){if(!exact(x,["id","revision"])||!rev(x.revision))fail("INVALID","Revisión de recibo incompatible.");operationReceiptPath("receipt",scope,x.id);}
 return Object.freeze(v.map(x=>Object.freeze({...x})));
}
function validateSummary(s,request){
 const op=request.operation;
 const target=treeKinds.includes(request.kind)?op.intent.id:op.pageId;
 if(!kinds.includes(request.kind)||!exact(s,summaryFields(request))||s.status!=="confirmed"||s.synthetic!==true||
 s.kind!==request.kind||s.operationId!==op.operationId||s.pageId!==target||
 !Number.isSafeInteger(s.writeCount)||s.writeCount<0||s.writeCount>19||s.noOp!==(s.writeCount===0))
 fail("INVALID","Recibo de operación incompatible.");
 if(treeKinds.includes(request.kind)){
  if(!rev(s.treeRevision)||s.treeRevision!==op.expectedTreeRevision+(s.noOp?0:1)||["template","freePage"].includes(request.kind)&&(s.noOp||s.writeCount!==op.intent.blockIds.length+2))fail("INVALID","Revisión de árbol incompatible.");
 }else if(request.kind==="save"||request.kind==="named"){
  if(s.noOp||s.writeCount!==1||s.blockId!==op.blockId||!rev(s.blockRevision)||s.blockRevision!==op.expectedRevision+(request.kind==="save"?1:0))fail("INVALID","Recibo de contenido incompatible.");
  if(request.kind==="named")operationReceiptPath("receipt",request.scope,s.checkpointId);
 }else if(request.kind==="restoreCheckpoint"){
  if(s.noOp||s.writeCount!==2||s.blockId!==op.blockId||!rev(s.blockRevision)||s.blockRevision!==op.expectedRevision+1||s.checkpointId===op.checkpointId)fail("INVALID","Recibo de restauración incompatible.");
  operationReceiptPath("receipt",request.scope,s.checkpointId);
 }else if(!rev(s.structureRevision)||s.structureRevision!==op.expectedStructureRevision+(s.noOp?0:1))fail("INVALID","Revisión estructural incompatible.");
 const extra={};
 if(treeKinds.includes(request.kind)){
  extra.changedPages=vector(s.changedPages,request.scope);extra.changedBlocks=vector(s.changedBlocks,request.scope);
  if(s.noOp?(extra.changedPages.length!==0||extra.changedBlocks.length!==0):(!extra.changedPages.length||s.writeCount!==1+extra.changedPages.length+extra.changedBlocks.length||!extra.changedPages.some(x=>x.id===op.intent.id)))fail("INVALID","Vector de árbol incompatible.");
  if(["template","freePage"].includes(request.kind)){
   if(extra.changedPages.length!==1||extra.changedPages[0].revision!==1||!equal(extra.changedBlocks.map(x=>x.id).sort(),[...op.intent.blockIds].sort())||extra.changedBlocks.some(x=>x.revision!==1))fail("INVALID","Vector de creación incompatible.");
  }else if(extra.changedBlocks.length||request.kind==="pageMetadata"&&extra.changedPages.length>1)fail("INVALID","Vector de metadatos incompatible.");
 }else if(structureKinds.includes(request.kind)){
  extra.changedBlocks=vector(s.changedBlocks,request.scope);
  const before=new Map(op.expectedRevisions.map(x=>[x.id,x.revision]));
  if(s.noOp?extra.changedBlocks.length!==0:(!extra.changedBlocks.length||s.writeCount<1+extra.changedBlocks.length||s.writeCount>3+extra.changedBlocks.length))fail("INVALID","Vector estructural incompatible.");
  for(const x of extra.changedBlocks)if(before.has(x.id)?x.revision!==before.get(x.id)+1:x.id!==op.intent.newId||x.revision!==1)fail("INVALID","Revisión estructural incompatible.");
 }
 return Object.freeze({...s,...extra});
}
export function createOperationReceipt({actor,request,fingerprint,summary}){
 if(!digestOk(fingerprint))fail("INVALID","Huella inválida.");
 const path=operationReceiptPath(actor.uid,request.scope,request.operation.operationId);
 const checked=validateSummary(summary,request);
 return Object.freeze({method:"create",path,fields:Object.freeze({schemaVersion:1,fingerprint,summary:checked}),serverTimestampFields:Object.freeze(["createdAt"])});
}
export function readOperationReceipt({actor,request,fingerprint,data}){
 operationReceiptPath(actor.uid,request.scope,request.operation.operationId);
 if(!digestOk(fingerprint))fail("INVALID","Huella inválida.");
 if(data===null)return Object.freeze({status:"unknown",receipt:null});
 if(!exact(data,["schemaVersion","fingerprint","summary","createdAt"])||data.schemaVersion!==1||!digestOk(data.fingerprint)||
 !exact(data.createdAt,["seconds","nanoseconds"])||!Number.isSafeInteger(data.createdAt.seconds)||data.createdAt.seconds<0||data.createdAt.seconds>253402300799||
 !Number.isSafeInteger(data.createdAt.nanoseconds)||data.createdAt.nanoseconds<0||data.createdAt.nanoseconds>=1000000000)
 fail("INVALID","Recibo físico incompatible.");
 if(data.fingerprint!==fingerprint)fail("CONFLICT","Identidad de operación reutilizada con otro comando.");
 return Object.freeze({status:"committed",receipt:validateSummary(data.summary,request)});
}
