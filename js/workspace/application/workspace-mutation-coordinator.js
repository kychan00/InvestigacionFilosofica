import {readRecoveryDraft,compareRecoveryDraft} from "./draft-recovery.js";
import {encodeWorkspaceBackup} from "./workspace-backup.js";
import {createBlockSaveController} from "./block-save-controller.js";
import {validateScope,validBlockId} from "../domain/block-schema.js";
import {validateStructuralOperation} from "./structural-operation.js";
import {validatePageTreeOperation} from "./page-tree-operation.js";
import {validateNamedCheckpoint,validateRestoreCheckpoint} from "./block-checkpoint.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

const validators={mutateStructure:validateStructuralOperation,mutateTree:validatePageTreeOperation,createCheckpoint:validateNamedCheckpoint,restoreCheckpoint:validateRestoreCheckpoint};
const definitive=new Set(["CONFLICT","INVALID","NOT_FOUND","READ_ONLY","LIMIT","SESSION_ENDED","UNAUTHENTICATED"]);
const frozenCopy=value=>{
  const clone=JSON.parse(JSON.stringify(value));
  function freeze(v){if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;}
  return freeze(clone);
};
// One synthetic scope session per coordinator. This is a client-side barrier,
// not a distributed lock. Other tabs still require repository CAS.
export function createWorkspaceMutationCoordinator({session,scope,allocateOperationId,scheduler,onChange=()=>{}}){
  if(!session||["readTree","readPage","saveBlock","listCheckpoints","close",...Object.keys(validators)].some(k=>typeof session[k]!=="function")||typeof allocateOperationId!=="function"||typeof onChange!=="function")fail("INVALID","Sesión de coordinación inválida.");
  const owner=Object.freeze({...validateScope(scope)}),editors=new Map();
  let busy=false,closed=false,uncertain=null,review=null,recoveryPreview=null;
  function current(){if(closed)fail("SESSION_ENDED","Sesión finalizada.");}
  function available(){current();if(busy||uncertain)fail("BUSY","Resuelva primero la operación pendiente.");}
  function status(){return Object.freeze({closed,busy,uncertain:uncertain?Object.freeze({method:uncertain.method,operationId:uncertain.op.operationId}):null,
    pages:Object.freeze([...editors].map(([pageId,c])=>Object.freeze({pageId,...c.status()})))});}
  function notify(){if(!closed){try{onChange(status());}catch{/* presentation cannot change repository outcome */}}}
  function enter(){available();recoveryPreview=null;busy=true;notify();}
  function leave(){busy=false;notify();}
  async function openPage(pageId){
    if(!validBlockId(pageId))fail("INVALID","Página inválida.");
    available();if(editors.has(pageId))fail("BUSY","La página ya tiene una sesión de edición.");
    enter();
    try{
      const snapshot=await session.readPage(pageId);
      if(!snapshot?.visible||snapshot.writable===false||snapshot.page?.id!==pageId||!Array.isArray(snapshot.blocks))fail("READ_ONLY","Página no editable.");
      // The coordinator owns the scope session. Closing one editor does not
      // close other pages or the underlying repository session.
      const c=createBlockSaveController({session:{saveBlock:op=>session.saveBlock(op),close(){}},scope:owner,pageId,confirmed:snapshot.blocks,allocateOperationId,scheduler,onChange:()=>notify()});
      editors.set(pageId,c);
      // The view may edit, flush and compare, but may not close/discard the
      // controller independently of the scope barrier.
      const {close:privateClose,stageReviewed:privateStage,...publicController}=c;
      return Object.freeze({snapshot,controller:Object.freeze(publicController)});
    }finally{leave();}
  }
  function closePage(pageId){
    available();const c=editors.get(pageId);if(!c)return true;
    if(!c.close())return false;editors.delete(pageId);notify();return true;
  }
  function assertClean(ids){
    for(const id of ids){const c=editors.get(id),s=c?.status();if(s&&(s.pending||s.saving))fail("PENDING_DRAFT","Hay borradores pendientes en una página afectada. Guarde o resuelva antes de continuar.");}
  }
  function invalidate(ids){
    // No await or callbacks between the check and closing clean controllers.
    assertClean(ids);
    for(const id of ids){const c=editors.get(id);if(c){if(!c.close())fail("PENDING_DRAFT","No se pudo cerrar la sesión de edición.");editors.delete(id);}}
  }
  async function affected(method,op){
    if(method!=="mutateTree")return [op.pageId];
    if(!["move","archive","restore"].includes(op.intent.kind))return [];
    const tree=await session.readTree();
    if(tree.treeRevision!==op.expectedTreeRevision)fail("CONFLICT","El árbol cambió; vuelva a revisar la operación.");
    const parents=new Map(tree.pages.map(p=>[p.id,p.parentPageId]));
    return [...editors.keys()].filter(id=>{
      let p=id;const visited=new Set();
      while(p!==null&&p!==undefined&&!visited.has(p)){if(p===op.intent.id)return true;visited.add(p);p=parents.get(p);}
      return false;
    });
  }
  function checkAck(method,op,ack){
    if(ack?.status!=="confirmed")fail("ACK_UNKNOWN","Confirmación no verificable.");
    if(method==="mutateStructure"&&(!Array.isArray(ack.blocks)||ack.structureRevision!==(ack.blocks.length?op.expectedStructureRevision+1:op.expectedStructureRevision)))fail("ACK_UNKNOWN","Confirmación estructural no verificable.");
    if(method==="mutateTree"&&(!Array.isArray(ack.pages)||!Array.isArray(ack.blocks)||(!ack.pages.length&&ack.blocks.length)||ack.treeRevision!==(ack.pages.length?op.expectedTreeRevision+1:op.expectedTreeRevision)))fail("ACK_UNKNOWN","Confirmación de árbol no verificable.");
    if(method==="restoreCheckpoint"&&(ack.block?.id!==op.blockId||ack.block?.pageId!==op.pageId||ack.block?.revision!==op.expectedRevision+1||ack.block?.lastOperationId!==op.operationId))fail("ACK_UNKNOWN","Confirmación de restauración no verificable.");
    if(method==="createCheckpoint"&&(ack.checkpoint?.blockId!==op.blockId||ack.checkpoint?.pageId!==op.pageId||ack.checkpoint?.baseRevision!==op.expectedRevision||ack.checkpoint?.label!==op.label))fail("ACK_UNKNOWN","Confirmación de versión no verificable.");
    return ack;
  }
  async function dispatch(entry,retrying=false){
    try{
      const ack=checkAck(entry.method,entry.op,await session[entry.method](entry.op));
      uncertain=null;review=null;return ack;
    }catch(error){
      // A later conflict is not proof an earlier ambiguous commit did not happen.
      if(retrying||!definitive.has(error?.code)){uncertain=entry;review=null;}
      throw error;
    }
  }
  async function mutate(method,operation){
    available();
    if(!Object.hasOwn(validators,method))fail("INVALID","Mutación no disponible.");
    validators[method](operation);const op=frozenCopy(operation);
    enter();
    try{
      const ids=await affected(method,op);
      // New edits during the async ancestry read are included by the final check.
      assertClean(ids);invalidate(ids);
      return await dispatch(Object.freeze({method,op,ids:Object.freeze(ids)}));
    }finally{leave();}
  }
  async function retryUncertain(){
    current();if(busy||!uncertain)fail("BUSY","No hay operación disponible para reintento.");
    busy=true;notify();try{return await dispatch(uncertain,true);}finally{leave();}
  }
  async function inspectUncertain(){
    current();if(busy||!uncertain)fail("BUSY","No hay operación para revisar.");
    busy=true;notify();review=null;
    try{
      const entry=uncertain;
      const snapshot=entry.method==="mutateTree"?await session.readTree():await session.readPage(entry.op.pageId);
      const checkpoints=["createCheckpoint","restoreCheckpoint"].includes(entry.method)?await session.listCheckpoints(entry.op.pageId):null;
      // Read-only evidence. No claim that the ambiguous operation committed.
      review=Object.freeze({method:entry.method,operation:entry.op,snapshot,checkpoints});
      return review;
    }finally{leave();}
  }
  function acknowledgeReview(evidence){
    current();if(busy||!uncertain||!review||evidence!==review)return false;
    uncertain=null;review=null;notify();return true;
  }
  async function previewRecovery(evidence,blockId){
    available();const d=readRecoveryDraft(evidence,blockId,owner);
    enter();
    try{
      const snapshot=await session.readPage(d.pageId);
      recoveryPreview=compareRecoveryDraft(d,snapshot,owner);
      return recoveryPreview;
    }finally{leave();}
  }
  async function stageRecovery(preview){
    available();
    if(!preview||preview!==recoveryPreview||!preview.canStage)fail("INVALID","Seleccione un borrador comparado y compatible.");
    const c=editors.get(preview.pageId);
    if(!c)fail("NOT_FOUND","Abra primero la página y vuelva a comparar el borrador.");
    enter();
    try{
      const snapshot=await session.readPage(preview.pageId);
      const latest=compareRecoveryDraft(preview.source,snapshot,owner);
      if(!latest.canStage||!equal(latest.current,preview.current))fail("CONFLICT","El bloque cambió; vuelva a comparar.");
      // A page editor may have received edits during the await.
      assertClean([preview.pageId]);
      const staged=c.stageReviewed(preview.blockId,{expectedRevision:latest.current.revision,expectedPayload:latest.current.payload,payload:preview.source.draft,excludedOperationId:preview.source.originalOperation?.operationId??null});
      return Object.freeze({staged,state:staged?"reviewed":"alreadyPresent"});
    }finally{leave();}
  }
  function dismissRecovery(preview){
    available();if(!preview||preview!==recoveryPreview)return false;
    recoveryPreview=null;notify();return true;
  }
  function pendingSnapshots(){
    current();return Object.freeze([...editors.values()].map(c=>c.pendingSnapshot()).filter(s=>s.blocks.length));
  }
  function exportBackup(){
    current();if(busy)fail("BUSY","Espere a que termine la operación en curso.");
    if(typeof session.readBackup!=="function")fail("READ_ONLY","Captura integral no disponible.");
    // Synchronous snapshot only in the synthetic adapter; never assume an async
    // remote traversal is a consistent snapshot. Preserve sent/uncertain separately.
    const confirmed=session.readBackup();
    if(!confirmed||typeof confirmed.then==="function")fail("READ_ONLY","Se requiere captura consistente del ámbito.");
    return encodeWorkspaceBackup({scope:owner,confirmed,pending:pendingSnapshots(),uncertain:uncertain?{method:uncertain.method,operation:uncertain.op}:null});
  }
  function close(){
    if(closed)return true;
    if(busy||uncertain||[...editors.values()].some(c=>{const s=c.status();return s.pending||s.saving;}))return false;
    for(const c of editors.values())c.close();
    editors.clear();closed=true;session.close();return true;
  }
  return Object.freeze({openPage,closePage,mutate,retryUncertain,inspectUncertain,acknowledgeReview,previewRecovery,stageRecovery,dismissRecovery,pendingSnapshots,exportBackup,status,close});
}
