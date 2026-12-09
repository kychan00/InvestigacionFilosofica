import {mountAuthorizedNotebook} from "./authorized-notebook-surface.mjs";
import {createEmulatorNotebookReadSession} from "../../../js/workspace/application/notebook-projection.js";
import {newResearchNote} from "../../../js/research-notes-model.js";
import {planReadingEnrollment,planReadingWrite} from "../../../js/workspace/application/reading-persistence-contract.js";
import {repositoryFail as fail} from "../../../js/workspace/application/workspace-repository-contract.js";
// Browser fixture of the authorized port, not Firebase Auth or server evidence.
// Keep the editable document independent of the private catalogue.
const uid="authorized-lab",scope={scopeKind:"project",projectId:"qa-project"},pageId="qa-page";
const work={id:"w",title:"Obra autorizada ficticia",authors:[{name:"Autor ficticio"}],year:1900,type:"book"};
let notes=[{id:"n",...newResearchNote(work,{type:"quote",title:"Nota autorizada ficticia",body:"Literal privado ficticio QA.",locator:{type:"page",value:"12"}})}];
const part=records=>({records,fromCache:false,hasPendingWrites:false});
const editFixture=new URLSearchParams(location.search).get("reading-edit")==="1";
const time={seconds:1,nanoseconds:0};
let stored=planReadingEnrollment(undefined,"fixture-epoch-000001",time).record,lostAck=false;
const project={id:scope.projectId,exists:true,fromCache:false,hasPendingWrites:false,...(editFixture?{readingRoot:{workspaceVersion:1,workspaceActivationId:"activation-a",status:"active"}}:{})};
let context={uid,emailVerified:true,epoch:"fixture-one"},ownerChange=null;
const driver={environment:"emulator",readContext:()=>context,subscribeOwnerChange(fn){ownerChange=fn;return()=>{ownerChange=null;};},
 async readBundle(request,{signal}={}){
  if(signal?.aborted||!context)throw Error("Fixture closed");
  const works=editFixture?[{...work,wsReading:stored}]:[work];
  return {uid,epoch:request.epoch,projectId:scope.projectId,library:part([work]),works:part(works),notes:part(notes),projectBefore:project,projectAfter:project,...(editFixture?{includeReadings:true,includeReadingBibliography:true,worksAfter:part(works),bibliographies:part([{id:"w",exists:false,record:null}])}:{})};
 }};
const session=createEmulatorNotebookReadSession({uid,scope,driver,includeReadings:editFixture,includeReadingBibliography:editFixture});
const fixtureReadingWrite=editFixture?async cmd=>{
 if(!context)fail("UNAUTHENTICATED","Fixture cerrada");
 if(cmd.expectedActivationId!=="activation-a"||cmd.ref.id!=="w")fail("CONFLICT","Asignación cambió");
 const {scope:owner,expectedActivationId,...op}=cmd;
 const result=planReadingWrite(stored,op,owner,{seconds:stored.updatedAt.seconds+1,nanoseconds:0});
 stored=result.record;if(lostAck&&result.changed){lostAck=false;fail("ACK_UNKNOWN","Confirmación ficticia perdida");}
 return {status:result.changed?"updated":"unchanged",requiresFreshRead:true};
}:null;
if(editFixture){
 const root=document.getElementById("spike");
 for(const [label,act] of [["Simular cambio concurrente",()=>{stored=planReadingWrite(stored,{ref:{kind:"workProject",...scope,id:"w"},expectedEpoch:stored.assignmentEpoch,expectedRevision:stored.revision,state:{role:"primary",status:"reading",currentPage:60,totalPages:100}},scope,{seconds:stored.updatedAt.seconds+1,nanoseconds:0}).record;}],["Simular pérdida de confirmación",()=>{lostAck=true;}]]){
  const b=document.createElement("button");b.type="button";b.textContent=label;b.addEventListener("click",()=>{if(context)act();});root.append(b);
 }
}
mountAuthorizedNotebook({session,uid,scope,pageId,includeReadings:editFixture,fixtureReadingWrite,labelText:"Fixture visual del puerto autorizado · sin Firebase real ni datos privados.",endLabel:"Simular fin de sesión autorizada",endSession(){context=null;ownerChange?.();},fixtureEdit(){notes=notes.map(n=>({...n,body:"Literal privado ficticio QA actualizado."}));}});
