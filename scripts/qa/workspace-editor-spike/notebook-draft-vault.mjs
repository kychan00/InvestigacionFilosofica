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
  put(uid,scope,model){
   const key=valid(uid,scope);
   if(!model||typeof model.snapshot!=="function"||model.scope?.scopeKind!==scope.scopeKind||model.scope?.projectId!==scope.projectId)throw TypeError("Invalid draft scope");
   if(!drafts.has(key)&&drafts.size>=capacity)throw Error("Draft capacity reached");
   drafts.set(key,model);
  },
  take(uid,scope){const key=valid(uid,scope),model=drafts.get(key)??null;drafts.delete(key);return model;},
  clear(){drafts.clear();},
  get size(){return drafts.size;}
 });
}
