import {planWorkspaceImport,planArchivedWorkspaceImport} from "./workspace-import.js";
import {planPageTreeOperation,validatePageTreeOperation} from "./page-tree-operation.js";
import {validateNamedCheckpoint,validateRestoreCheckpoint,checkpointSnapshot,planCheckpointRestore} from "./block-checkpoint.js";
import {planStructuralOperation,validateStructuralOperation} from "./structural-operation.js";
import {createPageTree} from "../domain/page-tree.js";
import {createBlockDocument} from "../domain/block-document.js";
import {validBlockId,validateScope,isKnownBlock} from "../domain/block-schema.js";
import {repositoryScopeKey,repositoryFail as fail,validateBlockSave,equalRepositoryPayload} from "./workspace-repository-contract.js";
// Synthetic adapter only. No Firebase, storage, network, auth SDK or production authorization.
// The synchronous critical section models CAS, not distributed Firestore semantics.
export function createMemoryWorkspaceRepository({synthetic,roots,clock=()=>Date.now()}){
  if(synthetic!==true||!Array.isArray(roots)||typeof clock!=="function")fail("INVALID","Repositorio sintético requerido.");
  const stores=new Map();
  const states=new Set(["active","archived","paused","deleting","purging"]);
  for(const fixture of roots){
    const scope=Object.freeze({...validateScope(fixture.scope)}),key=repositoryScopeKey(fixture.uid,scope);
    if(stores.has(key)||!states.has(fixture.status)||!Array.isArray(fixture.pages)||!Array.isArray(fixture.blocks))fail("INVALID","Fixture inválido.");
    const pages=createPageTree(fixture.pages),blocks=new Map();
    for(const b of fixture.blocks){
      if(!pages.get(b.pageId)||blocks.has(b.id))fail("INVALID","Bloque sin página o duplicado.");
      blocks.set(b.id,b);
    }
    for(const p of pages.snapshot()){
      const model=createBlockDocument({pageId:p.id,scope,initial:[...blocks.values()].filter(b=>b.pageId===p.id)});
      for(const b of model.snapshot())blocks.set(b.id,Object.freeze({...b,lastOperationId:null,updatedAt:null}));
    }
    stores.set(key,{scope,pages,blocks,status:fixture.status,workspaceVersion:fixture.workspaceVersion,structures:new Map(pages.snapshot().map(p=>[p.id,1])),lastStructural:new Map(),checkpoints:new Map(),lastRestore:new Map(),treeRevision:1,lastTree:null});
  }
  const sessions=new Set(),importPlans=new WeakMap();
  let offline=false,loseNextAck=false;
  function connect(actor,scope){
    if(!actor||actor.emailVerified!==true||!validBlockId(actor.uid))fail("UNAUTHENTICATED","Sesión sintética no verificada.");
    const key=repositoryScopeKey(actor.uid,scope),token={active:true};
    sessions.add(token);
    function root(write=false){
      if(!token.active)fail("SESSION_ENDED","Sesión finalizada.");
      if(offline)fail("OFFLINE","Repositorio sintético sin conexión.");
      const s=stores.get(key);
      if(!s||["deleting","purging"].includes(s.status))fail("NOT_FOUND","Ámbito no disponible.");
      if(write&&(s.status!=="active"||s.workspaceVersion!==1))fail("READ_ONLY","Ámbito no habilitado para escritura.");
      return s;
    }
    function readBackup(){
      const s=root(),pages=s.pages.snapshot();
      const canonical=({lastOperationId,updatedAt,...block})=>Object.freeze(block);
      return Object.freeze({treeRevision:s.treeRevision,pages,documents:Object.freeze(pages.map(p=>Object.freeze({
        pageId:p.id,structureRevision:s.structures.get(p.id),blocks:Object.freeze([...s.blocks.values()].filter(b=>b.pageId===p.id).sort((a,b)=>a.rank-b.rank||(a.id<b.id?-1:a.id>b.id?1:0)).map(canonical))
      }))),checkpoints:Object.freeze([...s.checkpoints.values()])});
    }
    function readTree(){
      const s=root();
      return Object.freeze({treeRevision:s.treeRevision,pages:s.pages.snapshot(),synthetic:true});
    }
    function mutateTree(op){
      const s=root(true);validatePageTreeOperation(op);
      const last=s.lastTree;
      if(last?.operation.operationId===op.operationId){
        if(equalRepositoryPayload(last.operation,op)&&last.treeRevision===s.treeRevision&&last.blocks.every(b=>s.blocks.get(b.id)?.revision===b.revision))
          return Object.freeze({status:"confirmed",treeRevision:s.treeRevision,pages:last.pages,blocks:last.blocks,replayed:true});
        fail("CONFLICT","La operación de páginas ya no puede repetirse.");
      }
      const plan=planPageTreeOperation({op,scope:s.scope,pages:s.pages,treeRevision:s.treeRevision,hasBlockId:id=>s.blocks.has(id)});
      if(!plan.changed.length)return Object.freeze({status:"confirmed",treeRevision:s.treeRevision,pages:Object.freeze([]),blocks:Object.freeze([]),replayed:false});
      const timestamp=clock();if(!Number.isSafeInteger(timestamp)||timestamp<0)fail("INVALID","Reloj sintético inválido.");
      const blocks=Object.freeze(plan.blocks.map(b=>Object.freeze({...b,lastOperationId:op.operationId,updatedAt:timestamp})));
      const entry={operation:JSON.parse(JSON.stringify(op)),treeRevision:s.treeRevision+1,pages:plan.changed,blocks};
      // Commit metadata and initial template blocks as one synthetic transaction.
      s.pages=plan.pages;s.treeRevision=entry.treeRevision;
      if(op.intent.kind==="create")s.structures.set(op.intent.id,1);
      for(const b of blocks)s.blocks.set(b.id,b);
      s.lastTree=entry;
      if(loseNextAck){loseNextAck=false;fail("ACK_UNKNOWN","Operación de páginas no confirmada; reintente la misma operación.");}
      return Object.freeze({status:"confirmed",treeRevision:s.treeRevision,pages:entry.pages,blocks,replayed:false});
    }
    function readPage(pageId){
      const s=root(),page=s.pages.get(pageId);
      if(!page)fail("NOT_FOUND","Página no disponible.");
      const blocks=[...s.blocks.values()].filter(b=>b.pageId===pageId).sort((a,b)=>a.rank-b.rank||(a.id<b.id?-1:a.id>b.id?1:0));
      return Object.freeze({page,structureRevision:s.structures.get(pageId),visible:s.pages.visible(pageId),blocks:Object.freeze(blocks),synthetic:true});
    }
    function saveBlock(operation){
      const s=root(true),b=s.blocks.get(operation?.blockId);
      if(!b||!s.pages.visible(b.pageId))fail("NOT_FOUND","Bloque no disponible.");
      const payload=validateBlockSave(operation,b,s.scope);
      if(b.lastOperationId===operation.operationId){
        if(s.lastRestore.get(b.id)?.operation.operationId===operation.operationId||s.lastStructural.get(b.pageId)?.operation.operationId===operation.operationId)fail("CONFLICT","Identificador reservado a otra clase de operación.");
        if(b.revision===operation.expectedRevision+1&&equalRepositoryPayload(b.payload,payload))return Object.freeze({status:"confirmed",block:b,replayed:true});
        fail("CONFLICT","Identificador de operación reutilizado con contenido o revisión diferente.");
      }
      if(b.revision!==operation.expectedRevision)fail("CONFLICT","La revisión cambió; conserve el borrador.");
      if(b.revision>=Number.MAX_SAFE_INTEGER)fail("INVALID","Revisión agotada.");
      const updatedAt=clock();if(!Number.isSafeInteger(updatedAt)||updatedAt<0)fail("INVALID","Reloj sintético inválido.");
      const next=Object.freeze({...b,payload,revision:b.revision+1,lastOperationId:operation.operationId,updatedAt});
      s.blocks.set(b.id,next);
      if(loseNextAck){loseNextAck=false;fail("ACK_UNKNOWN","Resultado no confirmado; reintente la misma operación.");}
      return Object.freeze({status:"confirmed",block:next,replayed:false});
    }
    function mutateStructure(op){
      const s=root(true);validateStructuralOperation(op);
      if(!s.pages.visible(op.pageId))fail("NOT_FOUND","Página no disponible.");
      const revision=s.structures.get(op.pageId),last=s.lastStructural.get(op.pageId);
      const records=[...s.blocks.values()].filter(b=>b.pageId===op.pageId);
      if(last?.operation.operationId===op.operationId){
        if(equalRepositoryPayload(last.operation,op)&&last.revision===revision&&last.vector.length===records.length&&last.vector.every(v=>s.blocks.get(v.id)?.revision===v.revision)){
          return Object.freeze({status:"confirmed",structureRevision:revision,blocks:last.blocks,replayed:true});
        }
        fail("CONFLICT","La operación estructural ya no puede repetirse.");
      }
      const changes=planStructuralOperation({op,scope:s.scope,records,structureRevision:revision,hasId:id=>s.blocks.has(id)});
      if(!changes.length)return Object.freeze({status:"confirmed",structureRevision:revision,blocks:Object.freeze([]),replayed:false});
      const timestamp=clock();
      if(!Number.isSafeInteger(timestamp)||timestamp<0)fail("INVALID","Reloj sintético inválido.");
      const blocks=Object.freeze(changes.map(({after})=>Object.freeze({...after,lastOperationId:op.operationId,updatedAt:timestamp})));
      const snapshots=[];
      if(["archive","restore","split","join","convertSlash"].includes(op.intent.kind)){
        for(const {before,after} of changes){
          if(!before||equalRepositoryPayload(before.payload,after.payload)&&before.status===after.status&&before.type===after.type)continue;
          const checkpointId=JSON.stringify([op.operationId,before.id,after.revision]);
          if(s.checkpoints.has(checkpointId))fail("CONFLICT","Checkpoint ya existente.");
          snapshots.push(Object.freeze({id:checkpointId,blockId:before.id,pageId:op.pageId,baseRevision:before.revision,targetRevision:after.revision,reason:op.intent.kind,snapshot:Object.freeze({...before}),createdAt:timestamp}));
        }
      }
      // All validation and candidate construction precede any writes.
      const storedOperation=JSON.parse(JSON.stringify(op));
      const nextRevision=revision+1;
      for(const b of blocks)s.blocks.set(b.id,b);
      for(const snapshot of snapshots)s.checkpoints.set(snapshot.id,snapshot);
      s.structures.set(op.pageId,nextRevision);
      const vector=[...s.blocks.values()].filter(b=>b.pageId===op.pageId).map(b=>({id:b.id,revision:b.revision}));
      s.lastStructural.set(op.pageId,{operation:storedOperation,revision:nextRevision,vector,blocks});
      if(loseNextAck){loseNextAck=false;fail("ACK_UNKNOWN","Resultado estructural no confirmado; reintente la misma operación.");}
      return Object.freeze({status:"confirmed",structureRevision:nextRevision,blocks,replayed:false});
    }
    function createCheckpoint(op){
      const s=root(true);validateNamedCheckpoint(op);
      const b=s.blocks.get(op.blockId);
      if(!b||b.pageId!==op.pageId||b.status!=="active"||!s.pages.visible(op.pageId))fail("NOT_FOUND","Bloque no disponible.");
      // Match the physical codec and trusted named-checkpoint planner:
      // an unknown/read-only version may be exported, never newly written.
      if(!isKnownBlock(b))fail("READ_ONLY","Versión de bloque no escribible.");
      const id=JSON.stringify(["named",op.operationId,op.blockId]);
      const previous=s.checkpoints.get(id);
      if(previous){
        if(previous.reason==="named"&&previous.pageId===op.pageId&&previous.baseRevision===op.expectedRevision&&previous.label===op.label)
          return Object.freeze({status:"confirmed",checkpoint:previous,replayed:true});
        fail("CONFLICT","Identidad de versión reutilizada.");
      }
      if(b.revision!==op.expectedRevision)fail("CONFLICT","La revisión cambió; vuelva a seleccionar la versión.");
      const timestamp=clock();if(!Number.isSafeInteger(timestamp)||timestamp<0)fail("INVALID","Reloj sintético inválido.");
      const checkpoint=Object.freeze({id,blockId:b.id,pageId:b.pageId,baseRevision:b.revision,targetRevision:b.revision,reason:"named",label:op.label,snapshot:checkpointSnapshot(b),createdAt:timestamp});
      s.checkpoints.set(id,checkpoint);
      if(loseNextAck){loseNextAck=false;fail("ACK_UNKNOWN","Versión no confirmada; reintente la misma operación.");}
      return Object.freeze({status:"confirmed",checkpoint,replayed:false});
    }
    function restoreCheckpoint(op){
      const s=root(true);validateRestoreCheckpoint(op);
      const b=s.blocks.get(op.blockId);
      if(!b||b.pageId!==op.pageId||b.status!=="active"||!s.pages.visible(op.pageId))fail("NOT_FOUND","Bloque no disponible.");
      const last=s.lastRestore.get(b.id);
      if(last?.operation.operationId===op.operationId){
        if(equalRepositoryPayload(last.operation,op)&&b.revision===last.block.revision&&b.lastOperationId===op.operationId)
          return Object.freeze({status:"confirmed",block:b,checkpoint:last.checkpoint,replayed:true});
        fail("CONFLICT","La restauración ya no puede repetirse.");
      }
      if(b.lastOperationId===op.operationId)fail("CONFLICT","Identificador de operación reutilizado.");
      const restored=planCheckpointRestore({op,block:b,checkpoint:s.checkpoints.get(op.checkpointId),scope:s.scope});
      const timestamp=clock();if(!Number.isSafeInteger(timestamp)||timestamp<0)fail("INVALID","Reloj sintético inválido.");
      const id=JSON.stringify(["restore",op.operationId,b.id,restored.revision]);
      if(s.checkpoints.has(id))fail("CONFLICT","Checkpoint ya existente.");
      const checkpoint=Object.freeze({id,blockId:b.id,pageId:b.pageId,baseRevision:b.revision,targetRevision:restored.revision,reason:"restoreCheckpoint",snapshot:checkpointSnapshot(b),createdAt:timestamp});
      const next=Object.freeze({...restored,lastOperationId:op.operationId,updatedAt:timestamp});
      const entry={operation:JSON.parse(JSON.stringify(op)),block:next,checkpoint};
      // All checks precede both writes. Structure and rank remain unchanged.
      s.blocks.set(b.id,next);s.checkpoints.set(id,checkpoint);s.lastRestore.set(b.id,entry);
      if(loseNextAck){loseNextAck=false;fail("ACK_UNKNOWN","Restauración no confirmada; reintente la misma operación.");}
      return Object.freeze({status:"confirmed",block:next,checkpoint,replayed:false});
    }
    function listCheckpoints(pageId){
      const s=root();if(!s.pages.get(pageId))fail("NOT_FOUND","Página no disponible.");
      return Object.freeze([...s.checkpoints.values()].filter(c=>c.pageId===pageId));
    }
    return Object.freeze({readBackup,readTree,mutateTree,readPage,saveBlock,mutateStructure,createCheckpoint,restoreCheckpoint,listCheckpoints,close(){token.active=false;sessions.delete(token);}});
  }
  // Fault injection belongs to the test harness, never to a repository session.
  const control=Object.freeze({
    prepareImport({actor,targetScope,text,allocateId,mappings,targetCatalog,archiveFixture=false}){
      if(!actor||actor.emailVerified!==true||!validBlockId(actor.uid))fail("UNAUTHENTICATED","Sesión sintética no verificada.");
      const key=repositoryScopeKey(actor.uid,targetScope);
      if(stores.has(key))fail("CONFLICT","El ámbito de destino ya existe.");
      if(typeof archiveFixture!=="boolean")fail("INVALID","Modo de importación inválido.");
      if(archiveFixture&&stores.size!==0)fail("READ_ONLY","El archivo requiere un repositorio sintético aislado y vacío.");
      const plan=(archiveFixture?planArchivedWorkspaceImport:planWorkspaceImport)({text,targetScope,allocateId,mappings,targetCatalog});
      if(plan.report.ready)importPlans.set(plan,{key,archiveFixture});
      return plan;
    },
    commitImport(plan){
      const permit=importPlans.get(plan);
      if(!permit||!plan.report.ready)fail("INVALID","Plan de importación no autorizado por este repositorio.");
      const {key,archiveFixture}=permit;
      if(stores.has(key)||archiveFixture&&stores.size!==0)fail("CONFLICT","El ámbito de destino ya existe.");
      const scope=plan.report.targetScope,c=plan.confirmed;
      const pages=createPageTree(c.pages),blocks=new Map(),structures=new Map();
      for(const d of c.documents){
        const model=createBlockDocument({pageId:d.pageId,scope,initial:d.blocks});
        structures.set(d.pageId,d.structureRevision);
        for(const b of model.snapshot())blocks.set(b.id,Object.freeze({...b,lastOperationId:null,updatedAt:null}));
      }
      const entry={scope,pages,blocks,status:archiveFixture?"paused":"active",workspaceVersion:1,structures,lastStructural:new Map(),checkpoints:new Map(c.checkpoints.map(h=>[h.id,h])),lastRestore:new Map(),treeRevision:c.treeRevision,lastTree:null};
      stores.set(key,entry);importPlans.delete(plan);
      return Object.freeze({status:"confirmed",synthetic:true,scope,report:plan.report,recovery:plan.recovery});
    },
    setOffline(value){offline=value===true;},
    loseNextAcknowledgement(){loseNextAck=true;},
    setRootStatus(uid,scope,status){const s=stores.get(repositoryScopeKey(uid,scope));if(!s||!states.has(status))fail("INVALID","Fixture inválido.");s.status=status;},
    closeAll(){for(const token of sessions)token.active=false;sessions.clear();}
  });
  return Object.freeze({connect,control});
}
