// QA-only bounded memory, never serialized or exposed to another owner.
export function createNotebookDraftVault({capacity=3}={}){
 if(!Number.isInteger(capacity)||capacity<1||capacity>8)throw TypeError("Invalid draft capacity");
 const drafts=new Map();
 function valid(uid,scope){
  if(typeof uid!=="string"||!uid||scope?.scopeKind!=="project"||typeof scope.projectId!=="string"||!scope.projectId)throw TypeError("Invalid draft owner");
  return JSON.stringify([uid,scope.scopeKind,scope.projectId]);
 }
 return Object.freeze({
  hasRoom(uid,scope){return drafts.has(valid(uid,scope))||drafts.size<capacity;},
  canSwitch(uid,from,to){
   const oldKey=valid(uid,from),newKey=valid(uid,to);
   if(oldKey===newKey)return false;
   // Reserve a slot for the next active draft so forced revocation can park it.
   return drafts.size+(drafts.has(oldKey)?0:1)-(drafts.has(newKey)?1:0)<capacity;
  },
  put(uid,scope,model,recovery=null){
   const key=valid(uid,scope);
   if(!model||typeof model.snapshot!=="function"||model.scope?.scopeKind!==scope.scopeKind||model.scope?.projectId!==scope.projectId)throw TypeError("Invalid draft scope");
   if(!drafts.has(key)&&drafts.size>=capacity)throw Error("Draft capacity reached");
   drafts.set(key,Object.freeze({model,recovery}));
  },
  take(uid,scope){const key=valid(uid,scope),entry=drafts.get(key)??null;drafts.delete(key);return entry?.model??null;},
  takeEntry(uid,scope){const key=valid(uid,scope),entry=drafts.get(key)??null;drafts.delete(key);return entry;},
  clear(){drafts.clear();},
  get size(){return drafts.size;}
 });
}

// Preserve the canonical model even when best-effort evidence capture fails.
// The marker is not a recovered edit and must never be replayed.
export function parkNotebookDraft(vault,{uid,scope,surface},forced=false){
 const model=surface.model;
 let evidence;
 try{evidence=surface.captureRecovery(forced);}
 catch{evidence={previous:null,current:null,unavailable:true};}
 vault.put(uid,scope,model,evidence);
}
