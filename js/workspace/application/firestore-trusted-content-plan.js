import {validateBlockSave,repositoryFail as fail} from "./workspace-repository-contract.js";
import {validateNamedCheckpoint} from "./block-checkpoint.js";
import {workspaceDocumentPath,decodeWorkspaceRoot,decodePageRecord,decodeBlockRecord,encodeCheckpointRecord,validateCompletePageTree} from "./firestore-record-codec.js";
const stamp={seconds:0,nanoseconds:0};
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const exact=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export function validateTrustedSave(op){
 if(!exact(op,["pageId","blockId","operationId","expectedRevision","payload"])||!Number.isSafeInteger(op.expectedRevision)||op.expectedRevision<1)fail("INVALID","Guardado incompatible.");
}
function common({actor,scope,operation:op,observation},named){
 if(!actor||actor.emailVerified!==true)fail("UNAUTHENTICATED","Identidad verificada requerida.");
 if(named)validateNamedCheckpoint(op);else validateTrustedSave(op);
 const path=(collection,id)=>workspaceDocumentPath(actor.uid,scope,collection,id);
 path("wsPages",op.pageId);path("wsRevisions",op.operationId);
 const target=path("wsBlocks",op.blockId);
 if(!exact(observation,["root","pages","complete","block",...(named?["reservation"]:[])])||observation.complete!==true||!Array.isArray(observation.pages))fail("INVALID","Inventario incompleto.");
 if(!decodeWorkspaceRoot(scope,observation.root).writable)fail("READ_ONLY","Ámbito no editable.");
 let pages;
 try{pages=validateCompletePageTree(observation.pages.map(p=>decodePageRecord(p.id,p.data)));}catch(e){if(e.code)throw e;fail("INVALID","Árbol inválido.");}
 if(!pages.visible(op.pageId)||!observation.block)fail("NOT_FOUND","Bloque no disponible.");
 const decoded=decodeBlockRecord(op.blockId,observation.block,scope),b=decoded.record;
 if(b.pageId!==op.pageId||b.status!=="active")fail("NOT_FOUND","Bloque no disponible.");
 if(decoded.readOnly)fail("READ_ONLY","Versión desconocida.");
 if(b.revision!==op.expectedRevision||decoded.metadata.lastOperationId===op.operationId)fail("CONFLICT","Revisión u operación incompatible.");
 let writes,blockRevision,checkpointId;
 if(named){
  const res=observation.reservation;
  if(!exact(res,["id","exists"])||res.exists!==false)fail("CONFLICT","Identidad histórica ocupada.");
  checkpointId=res.id;
  const {createdAt,...fields}=encodeCheckpointRecord({id:checkpointId,blockId:b.id,pageId:b.pageId,baseRevision:b.revision,targetRevision:b.revision,reason:"named",label:op.label,snapshot:b,createdAt:0},{schemaVersion:1,operationId:op.operationId,createdAt:stamp},scope);
  writes=[{method:"create",path:path("wsRevisions",checkpointId),fields,serverTimestampFields:["createdAt"]}];blockRevision=b.revision;
 }else{
  const {pageId,...save}=op,payload=validateBlockSave(save,b,scope);
  if(b.revision>=Number.MAX_SAFE_INTEGER)fail("INVALID","Revisión agotada.");
  blockRevision=b.revision+1;
  writes=[{method:"update",path:target,fields:{payload,revision:blockRevision,lastOperationId:op.operationId,lastOperationKind:"save"},serverTimestampFields:["updatedAt"]}];
 }
 return freeze({protocol:"trusted-content-v1",authorized:false,clientRulesSupported:false,requiresSingleTransaction:true,scope:{...scope},operationId:op.operationId,pageId:op.pageId,blockId:b.id,blockRevision,...(named?{checkpointId}:{}),writes});
}
export const planTrustedSave=args=>common(args,false);
export const planTrustedNamedCheckpoint=args=>common(args,true);
