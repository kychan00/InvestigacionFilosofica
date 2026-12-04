import {createPageTree} from "../domain/page-tree.js";
import {createBlockDocument} from "../domain/block-document.js";
import {validBlockId,validateScope} from "../domain/block-schema.js";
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
    stores.set(key,{scope,pages,blocks,status:fixture.status,workspaceVersion:fixture.workspaceVersion});
  }
  const sessions=new Set();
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
    function readPage(pageId){
      const s=root(),page=s.pages.get(pageId);
      if(!page)fail("NOT_FOUND","Página no disponible.");
      const blocks=[...s.blocks.values()].filter(b=>b.pageId===pageId).sort((a,b)=>a.rank-b.rank||(a.id<b.id?-1:a.id>b.id?1:0));
      return Object.freeze({page,visible:s.pages.visible(pageId),blocks:Object.freeze(blocks),synthetic:true});
    }
    function saveBlock(operation){
      const s=root(true),b=s.blocks.get(operation?.blockId);
      if(!b||!s.pages.visible(b.pageId))fail("NOT_FOUND","Bloque no disponible.");
      const payload=validateBlockSave(operation,b,s.scope);
      if(b.lastOperationId===operation.operationId){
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
    return Object.freeze({readPage,saveBlock,close(){token.active=false;sessions.delete(token);}});
  }
  // Fault injection belongs to the test harness, never to a repository session.
  const control=Object.freeze({
    setOffline(value){offline=value===true;},
    loseNextAcknowledgement(){loseNextAck=true;},
    setRootStatus(uid,scope,status){const s=stores.get(repositoryScopeKey(uid,scope));if(!s||!states.has(status))fail("INVALID","Fixture inválido.");s.status=status;},
    closeAll(){for(const token of sessions)token.active=false;sessions.clear();}
  });
  return Object.freeze({connect,control});
}
