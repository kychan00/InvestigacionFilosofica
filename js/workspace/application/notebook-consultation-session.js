import {equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

// A single ephemeral read-only consultation. No subscriptions or authorization
// of its own: the caller must signal every relevant source/owner change.
export function createNotebookConsultationSession({consultation}){
 if(typeof consultation?.describe!=="function")throw new TypeError("Puerto de consulta requerido.");
 let current=null,disposed=false;
 function open(blockId){
  if(disposed||current)throw new Error("Cierre la consulta anterior.");
  const item=consultation.describe(blockId);current=item;return item;
 }
 function refresh(){
  if(disposed||!current)return Object.freeze({kind:"idle"});
  try{
   const next=consultation.describe(current.blockId);
   if(next.id!==current.id||next.pageId!==current.pageId)throw new Error("Identidad de consulta distinta.");
   if(equal(next,current))return Object.freeze({kind:"unchanged",item:current});
   current=next;return Object.freeze({kind:"updated",item:current});
  }catch{
   // Fail closed: do not return the previous item or underlying error text.
   current=null;return Object.freeze({kind:"invalidated"});
  }
 }
 function close(){current=null;}
 return Object.freeze({open,refresh,close,get current(){return current;},destroy(){close();disposed=true;}});
}
