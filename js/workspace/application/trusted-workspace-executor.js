import {validatePageTreeOperation} from "./page-tree-operation.js";
import {validateStructuralOperation,planStructuralOperation} from "./structural-operation.js";
import {planFirestoreTemplateCreation,planFirestoreFreePageCreation} from "./firestore-template-plan.js";
import {planTrustedSave,planTrustedNamedCheckpoint,validateTrustedSave} from "./firestore-trusted-content-plan.js";
import {planFirestorePageMovement,planFirestoreBlockMovement,planFirestorePageMetadata} from "./firestore-movement-plan.js";
import {planFirestoreComplexStructure,planFirestoreBasicStructure} from "./firestore-complex-structure-plan.js";
import {validateRestoreCheckpoint,validateNamedCheckpoint} from "./block-checkpoint.js";
import {planFirestoreCheckpointRestore} from "./firestore-checkpoint-restore-plan.js";
import {workspaceDocumentPath,decodePageRecord,decodeBlockRecord,decodeWorkspaceRoot} from "./firestore-record-codec.js";
import {repositoryFail as fail,WorkspaceRepositoryError,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";
import {validateScope} from "../domain/block-schema.js";
import {readAccountFence} from "./workspace-account-fence.js";
import {readWorkspaceUnfenced} from "./workspace-lifecycle-plan.js";
import {operationReceiptPath,fingerprintOperation,createOperationReceipt,readOperationReceipt} from "./workspace-operation-receipt.js";

const exact=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const routes=Object.freeze({
  template:planFirestoreTemplateCreation,freePage:planFirestoreFreePageCreation,save:planTrustedSave,named:planTrustedNamedCheckpoint,pageMove:planFirestorePageMovement,pageMetadata:planFirestorePageMetadata,basicStructure:planFirestoreBasicStructure,
  blockMove:planFirestoreBlockMovement,complex:planFirestoreComplexStructure,restoreCheckpoint:planFirestoreCheckpointRestore
});
function canonicalRequest(request){
  if(!exact(request,["kind","scope","operation"])||!Object.hasOwn(routes,request.kind))fail("INVALID","Comando no disponible.");
  validateScope(request.scope);
  const op=request.operation;
  if(["template","freePage","pageMove","pageMetadata"].includes(request.kind)){
    validatePageTreeOperation(op);
    if(request.kind==="pageMetadata"?!["rename","favorite","icon","archive","restore"].includes(op.intent.kind):request.kind==="pageMove"?op.intent.kind!=="move":op.intent.kind!=="create"||(op.intent.templateId==="free")!==(request.kind==="freePage"))fail("INVALID","Comando de árbol incompatible.");
  }else if(request.kind==="save"){
    validateTrustedSave(op);
  }else if(request.kind==="named"){
    validateNamedCheckpoint(op);
  }else if(request.kind==="restoreCheckpoint"){
    validateRestoreCheckpoint(op);
  }else{
    validateStructuralOperation(op);
    if(request.kind==="blockMove"?op.intent.kind!=="move":request.kind==="basicStructure"?!["insert","archive","restore"].includes(op.intent.kind):!["duplicate","split","join","convertSlash"].includes(op.intent.kind))fail("INVALID","Comando de bloque incompatible.");
  }
  return freeze(JSON.parse(JSON.stringify(request)));
}
function assertPlan(plan,actor,request,rootPath){
  if(plan.authorized!==false||plan.clientRulesSupported!==false||plan.requiresSingleTransaction!==true||
    plan.operationId!==request.operation.operationId||!equal(plan.scope,request.scope)||!Array.isArray(plan.writes)||plan.writes.length>19)
    fail("INVALID","Plan transaccional incompatible.");
  const paths=new Set();
  for(const w of plan.writes){
    if(!exact(w,["method","path","fields","serverTimestampFields"])||!["create","update"].includes(w.method)||!Array.isArray(w.path)||
       !w.fields||typeof w.fields!=="object"||Array.isArray(w.fields)||!Array.isArray(w.serverTimestampFields))
      fail("INVALID","Descriptor de escritura incompatible.");
    const isRoot=equal(w.path,rootPath);
    const collection=w.path.at(-2),id=w.path.at(-1);
    if(isRoot){
      if(w.method!=="update"||!exact(w.fields,["treeRevision","lastTreeOperationId","lastTreePageId"]))fail("INVALID","Escritura de raíz incompatible.");
    }else if(!equal(w.path,workspaceDocumentPath(actor.uid,request.scope,collection,id)))fail("INVALID","Ruta ajena al ámbito.");
    const expectedTimes=isRoot||w.method==="update"?["updatedAt"]:collection==="wsRevisions"?["createdAt"]:["createdAt","updatedAt"];
    if(!equal(w.serverTimestampFields,expectedTimes)||expectedTimes.some(k=>Object.hasOwn(w.fields,k))||
       (!isRoot&&collection==="wsRevisions"&&w.method!=="create"))fail("INVALID","Metadatos de escritura incompatibles.");
    const key=JSON.stringify(w.path);
    if(paths.has(key))fail("INVALID","Escritura duplicada.");
    paths.add(key);
  }
}
async function inventory(tx,path,filter){
  const data=await tx.list(path,{limit:501,...filter});
  if(!exact(data,["complete","records"])||data.complete!==true||!Array.isArray(data.records)||data.records.length>500)fail("LIMIT","Inventario transaccional incompleto o demasiado amplio.");
  return data.records;
}
async function observations(tx,actor,request,rootPath,reserve){
  const {scope,operation:op,kind}=request;
  const path=(collection,id)=>workspaceDocumentPath(actor.uid,scope,collection,id);
  const root=await tx.get(rootPath);
  if(!root)fail("NOT_FOUND","Ámbito no disponible.");
  if(!decodeWorkspaceRoot(scope,root).writable)fail("READ_ONLY","Ámbito no editable.");
  const pages=await inventory(tx,[...rootPath,"wsPages"],{});
  const observation={root,pages,complete:true};
  if(kind==="template"||kind==="freePage"){
    observation.blockExistence=[];
    for(const id of op.intent.blockIds)observation.blockExistence.push({id,exists:(await tx.get(path("wsBlocks",id)))!==null});
  }
  if(kind==="save"||kind==="named"){
    observation.block=await tx.get(path("wsBlocks",op.blockId));
    if(kind==="named"){
      const id=reserve(op.blockId);
      observation.reservation={id,exists:(await tx.get(path("wsRevisions",id)))!==null};
    }
  }
  if(kind==="restoreCheckpoint"){
    observation.block=await tx.get(path("wsBlocks",op.blockId));
    observation.source=await tx.get(path("wsRevisions",op.checkpointId));
    if(!observation.block||!observation.source)fail("NOT_FOUND","Bloque o versión no disponible.");
    const id=reserve(op.blockId);
    observation.reservation={id,exists:(await tx.get(path("wsRevisions",id)))!==null};
  }
  if(["blockMove","complex","basicStructure"].includes(kind)){
    const blocks=await inventory(tx,[...rootPath,"wsBlocks"],{pageId:op.pageId});
    Object.assign(observation,{blocks,completeBlocks:true});
    if(kind==="complex"||kind==="basicStructure"){
      const newId=op.intent.newId;
      observation.newBlock=newId?{id:newId,exists:(await tx.get(path("wsBlocks",newId)))!==null}:null;
      if(observation.newBlock?.exists)fail("CONFLICT","Identidad de bloque ya utilizada.");
      const page=pages.find(p=>p.id===op.pageId);
      if(!page)fail("NOT_FOUND","Página no disponible.");
      const meta=decodePageRecord(page.id,page.data).metadata;
      const records=blocks.map(b=>decodeBlockRecord(b.id,b.data,scope).record);
      const changes=planStructuralOperation({op,scope,records,structureRevision:meta.structureRevision,hasId:id=>id!==newId||observation.newBlock?.exists!==false});
      observation.checkpointExistence=[];
      for(const {before,after} of changes){
        if(!before||equal(before.payload,after.payload)&&before.type===after.type&&before.status===after.status)continue;
        const id=reserve(before.id);
        observation.checkpointExistence.push({blockId:before.id,id,exists:(await tx.get(path("wsRevisions",id)))!==null});
      }
    }
  }
  return observation;
}
// Local-only executor contract. No remote implementation. The port must
// implement an atomic transaction, repeat callbacks safely, and return the
// exact callback value only after confirmation. It is a trusted dependency,
// not a client-supplied object or a security boundary by itself.
export function createSyntheticTrustedWorkspaceExecutor({synthetic,authorize,runTransaction,allocateCheckpointId,receiptDigest=null}={}){
  if(synthetic!==true)fail("INVALID","Puerto sintético explícito requerido.");
  return buildExecutor({authorize,runTransaction,allocateCheckpointId,receiptDigest});
}
// Server composition only: no browser-supplied transaction or actor. A
// trusted identity verifier and durable receipts are mandatory.
export function createServiceTrustedWorkspaceExecutor({serverOnly,authorize,runTransaction,allocateCheckpointId,receiptDigest}={}){
  if(serverOnly!==true||typeof receiptDigest!=="function"||typeof authorize!=="function")fail("INVALID","Puerto de servicio confiable requerido.");
  return buildExecutor({authorize:async(credential,scope)=>{
    const actor=await authorize(credential,scope);
    if(actor?.revocationChecked!==true)fail("UNAUTHENTICATED","Identidad de servicio no verificada.");
    return actor;
  },runTransaction,allocateCheckpointId,receiptDigest});
}
function buildExecutor({authorize,runTransaction,allocateCheckpointId,receiptDigest}){
  if(typeof authorize!=="function"||typeof runTransaction!=="function"||typeof allocateCheckpointId!=="function")fail("INVALID","Puerto transaccional requerido.");
  if(receiptDigest!==null&&typeof receiptDigest!=="function")fail("INVALID","Huella confiable inválida.");
  async function context(request,credential){
    const cmd=canonicalRequest(request);
    const identity=await authorize(credential,cmd.scope);
    if(!identity||identity.emailVerified!==true||identity.allowed!==true)fail("UNAUTHENTICATED","Acceso al ámbito no autorizado.");
    const actor=Object.freeze({uid:identity.uid,emailVerified:true});
    const rootPath=workspaceDocumentPath(actor.uid,cmd.scope,"wsPages",cmd.operation.operationId).slice(0,-2);
    const receiptPath=receiptDigest?operationReceiptPath(actor.uid,cmd.scope,cmd.operation.operationId):null;
    const fingerprint=receiptDigest?await fingerprintOperation({actor,request:cmd,digest:receiptDigest}):null;
    return {cmd,actor,rootPath,receiptPath,fingerprint};
  }
  async function inspect(tx,{cmd,actor,rootPath,receiptPath,fingerprint}){
    const root=await tx.get(rootPath);
    if(!root)fail("NOT_FOUND","Ámbito no disponible.");
    decodeWorkspaceRoot(cmd.scope,root); // archived/paused allowed; deleting/purging denied
    return readOperationReceipt({actor,request:cmd,fingerprint,data:await tx.get(receiptPath)});
  }
  async function reconcile(request,credential){
    if(!receiptDigest)fail("INVALID","Registro de recibos no habilitado.");
    const ctx=await context(request,credential),attempts=new Set();
    const result=await runTransaction(async tx=>{
      await readAccountFence(tx,ctx.actor.uid);
      await readWorkspaceUnfenced(tx,ctx.actor.uid,ctx.cmd.scope);
      const found=await inspect(tx,ctx);attempts.add(found);return found;
    });
    if(!attempts.has(result))fail("ACK_UNKNOWN","Lectura de confirmación no verificable.");
    return result;
  }
  async function execute(request,credential){
    const ctx=await context(request,credential);
    const {cmd,actor,rootPath,receiptPath,fingerprint}=ctx;
    const ids=new Map(),attempts=new Set();
    let staged=false;
    const reserve=blockId=>{
      if(!ids.has(blockId)){
        const id=allocateCheckpointId({operationId:cmd.operation.operationId,blockId});
        workspaceDocumentPath(actor.uid,cmd.scope,"wsRevisions",id);
        if([...ids.values()].includes(id))fail("INVALID","Reserva histórica duplicada.");
        ids.set(blockId,id);
      }
      return ids.get(blockId);
    };
    try{
      const confirmed=await runTransaction(async tx=>{
        if(!tx||typeof tx.get!=="function"||typeof tx.list!=="function"||typeof tx.stageWrites!=="function")fail("INVALID","Puerto transaccional incompleto.");
        await readAccountFence(tx,actor.uid);
        await readWorkspaceUnfenced(tx,actor.uid,cmd.scope);
        if(receiptPath){
          const found=await inspect(tx,ctx);
          if(found.status==="committed"){const replay=freeze({...found.receipt,replayed:true});attempts.add(replay);return replay;}
        }
        const observation=await observations(tx,actor,cmd,rootPath,reserve);
        const plan=routes[cmd.kind]({actor,scope:cmd.scope,operation:cmd.operation,observation});
        assertPlan(plan,actor,cmd,rootPath);
        // Revision vectors are derived from actual domain write descriptors,
        // never from browser input. No titles or payloads in receipts.
        const vector=collection=>plan.writes.filter(w=>w.path.length===rootPath.length+2&&w.path.at(-2)===collection).map(w=>({id:w.path.at(-1),revision:w.fields.revision}));
        const summary=freeze({status:"confirmed",synthetic:true,operationId:cmd.operation.operationId,kind:cmd.kind,
          pageId:plan.pageId,writeCount:plan.writes.length,noOp:plan.writes.length===0,
          ...(Object.hasOwn(plan,"treeRevision")?{treeRevision:plan.treeRevision,changedPages:vector("wsPages"),changedBlocks:vector("wsBlocks")}:{}),
          ...(Object.hasOwn(plan,"structureRevision")?{structureRevision:plan.structureRevision,changedBlocks:vector("wsBlocks")}:{}),
          ...(Object.hasOwn(plan,"blockRevision")?{blockId:plan.blockId,blockRevision:plan.blockRevision,...(Object.hasOwn(plan,"checkpointId")?{checkpointId:plan.checkpointId}:{})}:{})});
        const writes=receiptPath?[...plan.writes,createOperationReceipt({actor,request:cmd,fingerprint,summary})]:plan.writes;
        if(writes.length){staged=true;await tx.stageWrites(Object.freeze(writes));}
        attempts.add(summary);
        return summary;
      });
      if(!attempts.has(confirmed))fail("ACK_UNKNOWN","Confirmación transaccional no verificable.");
      return confirmed;
    }catch(error){
      // Even a domain conflict after a staged attempt is ambiguous from
      // this outer boundary; no automatic replay or retry with new IDs.
      if(staged)fail("ACK_UNKNOWN","Resultado no confirmado; requiere revisión.");
      if(error instanceof WorkspaceRepositoryError)throw error;
      fail("INVALID","No se pudo preparar la transacción.");
    }
  }
  return Object.freeze({execute,reconcile});
}
