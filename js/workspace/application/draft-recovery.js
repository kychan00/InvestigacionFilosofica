import {decodeWorkspaceBackup} from "./workspace-backup.js";
import {validBlockId,validateScope,validatePayload,isKnownBlock} from "../domain/block-schema.js";
import {repositoryFail as fail,equalRepositoryPayload as equal,validateBlockSave} from "./workspace-repository-contract.js";
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const shape=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const rev=n=>Number.isSafeInteger(n)&&n>=1;
// Read-only evidence for the original scope. Account ownership is NOT proven
// by a file; caller must explicitly select it in an authorized session.
export function recoveryEvidenceFromBackup(text){
  const {data}=decodeWorkspaceBackup(text);
  return freeze({sourceScope:data.scope,targetScope:data.scope,requiresReview:true,uncertain:data.uncertain,
    drafts:data.pending.flatMap(p=>p.blocks.map(b=>({sourcePageId:p.pageId,sourceBlockId:b.blockId,pageId:p.pageId,blockId:b.blockId,
      type:b.type,typeVersion:b.typeVersion,baseRevision:b.baseRevision,confirmed:b.confirmed,draft:b.draft,originalOperation:b.operation,originalState:b.state})))});
}
function validateEnvelope(evidence,scope){
  if(!shape(evidence,["sourceScope","targetScope","requiresReview","uncertain","drafts"])||evidence.requiresReview!==true||!Array.isArray(evidence.drafts)||evidence.drafts.length>250000)fail("INVALID","Evidencia de recuperación inválida.");
  validateScope(evidence.sourceScope);validateScope(evidence.targetScope);
  if(!equal(evidence.targetScope,scope))fail("INVALID","El borrador pertenece a otro ámbito.");
}
export function readRecoveryDraft(evidence,blockId,scope){
  validateEnvelope(evidence,scope);
  if(!validBlockId(blockId))fail("INVALID","Identidad de borrador inválida.");
  const matches=evidence.drafts.filter(d=>d?.blockId===blockId);
  if(matches.length!==1)fail("INVALID","Borrador no disponible o duplicado.");
  return validateDraft(matches[0],evidence.sourceScope);
}
// All-entry validation for a single journal page. Duplicate identities are
// rejected in one pass; no repeated scan of the entire draft array.
export function readRecoveryDrafts(evidence,scope){
  validateEnvelope(evidence,scope);
  const seen=new Set();
  return Object.freeze(evidence.drafts.map(d=>{
    const checked=validateDraft(d,evidence.sourceScope);
    if(seen.has(checked.blockId))fail("INVALID","Borrador duplicado.");
    seen.add(checked.blockId);return checked;
  }));
}
function validateDraft(d,sourceScope){
  if(!shape(d,["sourcePageId","sourceBlockId","pageId","blockId","type","typeVersion","baseRevision","confirmed","draft","originalOperation","originalState"])||
    !["sourcePageId","sourceBlockId","pageId","blockId"].every(k=>validBlockId(d[k]))||!rev(d.baseRevision)||!isKnownBlock(d)||
    !["paragraph","heading","list","quoteText","todo"].includes(d.type)||!["dirty","saving","offline","error","conflict","reviewed"].includes(d.originalState))fail("INVALID","Borrador incompatible.");
  const source={id:d.sourceBlockId,pageId:d.sourcePageId,status:"active",revision:d.baseRevision,type:d.type,typeVersion:d.typeVersion,payload:validatePayload(d.type,d.typeVersion,d.confirmed,sourceScope)};
  const draft=validateBlockSave({operationId:"validate",blockId:d.sourceBlockId,expectedRevision:d.baseRevision,payload:d.draft},source,sourceScope);
  let originalOperation=null;
  if(d.originalOperation!==null){
    const payload=validateBlockSave(d.originalOperation,source,sourceScope);
    if(d.originalOperation.expectedRevision!==d.baseRevision)fail("INVALID","Operación original incompatible.");
    originalOperation=Object.freeze({...d.originalOperation,payload});
  }
  return Object.freeze({...d,confirmed:source.payload,draft,originalOperation});
}
export function compareRecoveryDraft(d,snapshot,scope){
  if(snapshot?.page?.id!==d.pageId||!Array.isArray(snapshot.blocks))fail("INVALID","Lectura de recuperación inválida.");
  const b=snapshot.blocks.find(b=>b.id===d.blockId);
  const current=b?Object.freeze({id:b.id,pageId:b.pageId,type:b.type,typeVersion:b.typeVersion,status:b.status,revision:b.revision,payload:validatePayload(b.type,b.typeVersion,b.payload,scope)}):null;
  let state="unavailable";
  if(snapshot.visible&&current?.status==="active"&&current.pageId===d.pageId){
    if(current.type!==d.type||current.typeVersion!==d.typeVersion)state="incompatible";
    else{
      try{
        validateBlockSave({operationId:"validate",blockId:d.blockId,expectedRevision:current.revision,payload:d.draft},current,scope);
        state=equal(current.payload,d.draft)?"alreadyPresent":current.revision===d.baseRevision&&equal(current.payload,d.confirmed)?"sameBase":"differentBase";
      }catch{state="incompatible";}
    }
  }
  return Object.freeze({pageId:d.pageId,blockId:d.blockId,source:d,current,state,canStage:["sameBase","differentBase"].includes(state)});
}
