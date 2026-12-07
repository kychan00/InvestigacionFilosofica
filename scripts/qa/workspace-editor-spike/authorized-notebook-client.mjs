import {mountAuthorizedNotebook} from "./authorized-notebook-surface.mjs";
import {createEmulatorNotebookReadSession} from "../../../js/workspace/application/notebook-projection.js";
import {newResearchNote} from "../../../js/research-notes-model.js";
// Browser fixture of the authorized port, not Firebase Auth or server evidence.
// Keep the editable document independent of the private catalogue.
const uid="authorized-lab",scope={scopeKind:"project",projectId:"qa-project"},pageId="qa-page";
const work={id:"w",title:"Obra autorizada ficticia",authors:[{name:"Autor ficticio"}],year:1900,type:"book"};
let notes=[{id:"n",...newResearchNote(work,{type:"quote",title:"Nota autorizada ficticia",body:"Literal privado ficticio QA.",locator:{type:"page",value:"12"}})}];
const part=records=>({records,fromCache:false,hasPendingWrites:false});
const project={id:scope.projectId,exists:true,fromCache:false,hasPendingWrites:false};
let context={uid,emailVerified:true,epoch:"fixture-one"},ownerChange=null;
const driver={environment:"emulator",readContext:()=>context,subscribeOwnerChange(fn){ownerChange=fn;return()=>{ownerChange=null;};},
 async readBundle(request,{signal}={}){
  if(signal?.aborted||!context)throw Error("Fixture closed");
  return {uid,epoch:request.epoch,projectId:scope.projectId,library:part([work]),works:part([work]),notes:part(notes),projectBefore:project,projectAfter:project};
 }};
const session=createEmulatorNotebookReadSession({uid,scope,driver});
mountAuthorizedNotebook({session,uid,scope,pageId,labelText:"Fixture visual del puerto autorizado · sin Firebase real ni datos privados.",endLabel:"Simular fin de sesión autorizada",endSession(){context=null;ownerChange?.();},fixtureEdit(){notes=notes.map(n=>({...n,body:"Literal privado ficticio QA actualizado."}));}});
