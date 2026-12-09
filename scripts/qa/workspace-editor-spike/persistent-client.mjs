import {createBlockDocument} from "../../../js/workspace/domain/block-document.js";
import {createBlockSaveController} from "../../../js/workspace/application/block-save-controller.js";
import {equalRepositoryPayload as equal} from "../../../js/workspace/application/workspace-repository-contract.js";
import {createTiptapEditorUI} from "./editor-ui.mjs";
import {createButton} from "../../../js/shared/ui/button.js";
import {observeWidth} from "../../../js/shared/lifecycle/observe-width.js";
import {createScopeLifecycle} from "../../../js/shared/lifecycle/scope.js";
import {planStructuralOperation} from "../../../js/workspace/application/structural-operation.js";
import {prepareLocalStructure,compareLocalStructure} from "../../../js/workspace/application/local-structure-recovery.js";
import {structuralFocusTarget} from "../../../js/workspace/application/rich-editor-actions.js";
import {createLocalDraftJournal,createLocalDraftLifecycle} from "../../../js/workspace/application/local-draft-journal.js";
import {openIndexedDraftJournalPort} from "../../../js/workspace/application/indexed-draft-journal-port.js";
import {createLocalDraftCoordinator} from "../../../js/workspace/application/local-draft-coordinator.js";
import {prepareLocalEditorCandidate} from "../../../js/workspace/application/local-editor-candidate.js";
import {createLocalCandidateWriter} from "../../../js/workspace/application/local-candidate-writer.js";
import {previewJournalRecovery,sameJournalRecovery,previewJournalDiscard,reviewedJournalDiscard} from "../../../js/workspace/application/local-draft-review.js";
const root=document.getElementById("spike"),feedback=document.getElementById("consult");
root.classList.add("if-ws-persistent-lab");
const capability=document.querySelector('meta[name="workspace-capability"]').content;
const scope={scopeKind:"project",projectId:"p"};
const canonical=({lastOperationId,updatedAt,...b})=>b;
async function api(url,op){
 const response=await fetch(url,{method:op?"POST":"GET",headers:{"x-workspace-lab":capability,...(op?{"content-type":"application/json"}:{})},...(op?{body:JSON.stringify(op)}:{})});
 const data=await response.json();if(!response.ok)throw Object.assign(new Error(data.code??"ACK_UNKNOWN"),{code:data.code??"ACK_UNKNOWN"});return data;
}
const selector=document.createElement("select");selector.id="persistent-page";selector.setAttribute("aria-label","Página de investigación");selector.className="if-ui-input";
for(const [id,label] of [["a","Reflexión"],["b","Hipótesis"]]){const option=document.createElement("option");option.value=id;option.textContent=label;selector.append(option);}
const nav=document.createElement("label");nav.htmlFor=selector.id;nav.textContent="Página ";nav.append(selector);root.insertBefore(nav,feedback);
const copy=document.createElement("textarea");copy.hidden=true;copy.readOnly=true;copy.setAttribute("aria-label","Borrador para recuperar");copy.className="if-ui-input";root.append(copy);
const host=document.createElement("div");root.insertBefore(host,copy);
let active=null,busy=false,review=null,structuralRecovery=null;
let localPort=null,localLifecycle=null,localEpoch=null,localEnabled=false,localEntries=[],localPreview=null,stagedRecovery=null,discardPreview=null,privacyReview=null,revocationEvidence=null,checkingConsent=false,consentDeferred=false,consentScheduled=false,structureEntries=[],structurePreview=null,candidateEntries=[];
const localStatus=document.createElement("p");localStatus.setAttribute("role","status");localStatus.setAttribute("aria-label","Estado de recuperación local");localStatus.className="if-ws-kicker";localStatus.textContent="Recuperación local desactivada.";
const localPanel=document.createElement("section");localPanel.className="if-ws-editor-recovery if-ws-local-recovery";localPanel.setAttribute("aria-label","Recuperación local de prueba");
const localHeading=document.createElement("h2");localHeading.textContent="Recuperación local";
const localNotice=document.createElement("p");localNotice.className="if-ws-local-notice";localNotice.textContent="Opcional, solo datos ficticios. Guarda borradores en este navegador; no lo active en equipos compartidos. La gestión de privacidad permite conservar o eliminar copias tras revisar su contenido.";
const evidenceBox=document.createElement("textarea");evidenceBox.readOnly=true;evidenceBox.hidden=true;evidenceBox.rows=6;evidenceBox.className="if-ui-input";evidenceBox.setAttribute("aria-label","Evidencia local recuperable");
const localMessage=document.createElement("p");localMessage.setAttribute("role","status");localMessage.className="if-ws-local-message";
const enableLocal=createButton({label:"Activar recuperación local",variant:"primary",onPress:()=>void toggleLocal()});
const consultLocal=createButton({label:"Consultar borradores locales",disabled:true,onPress:()=>void listLocal()});
const retryLocal=createButton({label:"Reintentar copia local",disabled:true,onPress:()=>void retryLocalCopy()});
const candidateStatus=document.createElement("p");candidateStatus.setAttribute("role","status");candidateStatus.setAttribute("aria-label","Estado de candidatos locales");candidateStatus.textContent="Captura de candidatos desactivada.";
const candidateFallback=document.createElement("textarea");candidateFallback.hidden=true;candidateFallback.readOnly=true;candidateFallback.rows=5;candidateFallback.className="if-ui-input";candidateFallback.setAttribute("aria-label","Candidato no protegido para copiar");
const candidateRetry=createButton({label:"Reintentar evidencia de edición",disabled:true,onPress:()=>void retryCandidate()});
const candidateRelease=createButton({label:"He copiado o revisado el candidato no protegido",disabled:true,onPress:()=>{if(busy||!active?.candidateFallback)return;active.candidateFallback=null;candidateFallback.value="";candidateFallback.hidden=true;refreshLocalControls();}});
const suspendLocal=createButton({label:"Revisar evidencia y detener captura en esta pestaña",disabled:true,onPress:()=>void stopFailedCapture()});
const candidateList=createButton({label:"Consultar candidatos de edición",disabled:true,onPress:()=>void listCandidates()});
const candidatePanel=document.createElement("section");candidatePanel.className="if-ws-persistent-review";candidatePanel.hidden=true;candidatePanel.setAttribute("aria-label","Candidatos de edición locales");
const candidatePick=document.createElement("select");candidatePick.className="if-ui-input";candidatePick.setAttribute("aria-label","Candidato recuperado");
const candidateText=document.createElement("textarea");candidateText.readOnly=true;candidateText.rows=6;candidateText.className="if-ui-input";candidateText.setAttribute("aria-label","Texto de candidato recuperado");
const candidateNote=document.createElement("p");candidateNote.setAttribute("role","status");
const candidateConsent=document.createElement("input");candidateConsent.type="checkbox";candidateConsent.id="candidate-consent";candidateConsent.setAttribute("aria-label","Confirmo retirar el candidato local");
const candidateLabel=document.createElement("label");candidateLabel.htmlFor=candidateConsent.id;candidateLabel.append(candidateConsent," Confirmo retirar el candidato local después de revisar el texto.");
const candidateRemove=createButton({label:"Retirar candidato local",variant:"danger",disabled:true,onPress:()=>void removeCandidate()});
const closeCandidatePanel=createButton({label:"Cerrar candidatos",variant:"ghost",onPress:()=>{if(!busy){clearCandidates();refreshLocalControls();returnFocus(candidateList.element);}}});
const candidateActions=document.createElement("div");candidateActions.className="if-ws-editor-tools";candidateActions.append(candidateRemove.element,closeCandidatePanel.element);
const candidateHeading=document.createElement("h3");candidateHeading.textContent="Texto de sesiones anteriores";
candidatePanel.append(candidateHeading,candidatePick,candidateNote,candidateText,candidateLabel,candidateActions);
candidatePick.addEventListener("change",()=>{showCandidate();refreshLocalControls();});
candidateConsent.addEventListener("change",()=>refreshLocalControls());
function clearCandidates(){candidateEntries=[];candidatePick.replaceChildren();candidateText.value="";candidateConsent.checked=false;candidatePanel.hidden=true;candidateNote.textContent="";}
function showCandidate(){
 const e=candidateEntries[Number(candidatePick.value)];candidateConsent.checked=false;
 candidateText.value=e?JSON.stringify(e.evidence,null,2):"";
 candidateNote.textContent=e?"Texto no aceptado: copie manualmente lo necesario. Puede ser una composición ya terminada. No se aplicará al editor.":"No hay candidatos locales.";
}
function renderCandidates(entries){
 clearCandidates();candidateEntries=entries;candidatePanel.hidden=false;
 entries.forEach((e,i)=>{const option=document.createElement("option");option.value=String(i);option.textContent=(e.evidence.source==="composition"?"Composición":"Edición rechazada")+" · "+new Date(e.updatedAt).toLocaleString();candidatePick.append(option);});showCandidate();
}
async function listCandidates(){
 if(!canInspectStructure())return;
 const state=active;setBusy(true);clearLocalEvidence();
 try{if(state.candidate&&!await state.candidate.flush())throw Error("Candidato pendiente.");renderCandidates(await state.journal.listEditorCandidates(state.pageId));}
 catch{candidateNote.textContent="No se pudieron consultar los candidatos.";candidatePanel.hidden=false;}
 finally{setBusy(false);focusReview(candidatePanel);}
}
async function removeCandidate(){
 const e=candidateEntries[Number(candidatePick.value)];
 if(!e||!candidateConsent.checked||!canInspectStructure())return;
 const state=active;setBusy(true);
 try{
  if(state.candidate&&!await state.candidate.flush())throw Error("Candidato pendiente.");
  if(await state.journal.removeEditorCandidate({pageId:e.pageId,sourceSessionId:e.sessionId,expectedRevision:e.revision,expectedVersionId:e.versionId,reason:"discardReviewed"})!==true)throw Error("Retiro no confirmado.");
  renderCandidates(await state.journal.listEditorCandidates(state.pageId));localMessage.textContent="Candidato retirado. No se modificó Firestore.";
 }catch{clearCandidates();localMessage.textContent="No se confirmó el retiro. Consulte nuevamente.";}
 finally{setBusy(false);}
}
function candidateChanged(state,status){
 if(active!==state||!localEnabled)return;
 if(state.candidateFallback){candidateStatus.textContent="Candidato no protegido. Revise la evidencia en memoria.";refreshLocalControls();return;}
 const names={idle:"Sin candidatos pendientes de escritura.",pending:"Preparando evidencia de edición…",protected:"Candidato conservado localmente.",error:"Evidencia de edición no confirmada. Revise o reintente.",closed:"Captura de candidatos cerrada."};
 setStatus(candidateStatus,names[status.state]);refreshLocalControls();
}
function captureCandidate(state,event){
 if(active!==state||!localEnabled||!state.candidate)return;
 try{
  if(event===null){state.candidate.finish();return;}
  const evidence=prepareLocalEditorCandidate({scope,pageId:state.pageId,...event});
  if(!state.candidate.offer(event.key,evidence))throw Error("Captura cerrada.");
 }catch{
  // Not persisted: retain exact raw candidate for explicit manual copy.
  if(!state.candidateFallback||state.candidateFallback.key===event.key){state.candidateFallback=event;candidateFallback.value=JSON.stringify(event,null,2);candidateFallback.hidden=false;}
  candidateStatus.textContent="Candidato fuera de los límites o no registrado. Copie la evidencia en memoria.";refreshLocalControls();
 }
}
async function retryCandidate(){
 if(busy||!active?.candidate)return;
 setBusy(true);try{await active.candidate.retry();}finally{setBusy(false);}
}
const consultStructures=createButton({label:"Consultar operaciones estructurales locales",disabled:true,onPress:()=>void listStructuralEvidence()});
const structurePanel=document.createElement("section");structurePanel.hidden=true;structurePanel.className="if-ws-persistent-review";structurePanel.setAttribute("aria-label","Operaciones estructurales locales");
const structurePick=document.createElement("select");structurePick.className="if-ui-input";structurePick.setAttribute("aria-label","Operación estructural pendiente");
const structureNote=document.createElement("p");structureNote.setAttribute("role","status");
const structureExport=document.createElement("textarea");structureExport.readOnly=true;structureExport.rows=6;structureExport.className="if-ui-input";structureExport.setAttribute("aria-label","Evidencia estructural recuperada");
const structureConsent=document.createElement("input");structureConsent.type="checkbox";structureConsent.id="structure-review-consent";structureConsent.setAttribute("aria-label","Confirmo retirar esta evidencia estructural");
const structureLabel=document.createElement("label");structureLabel.htmlFor=structureConsent.id;structureLabel.append(structureConsent," Confirmo retirar esta evidencia local después de revisar y copiar lo necesario. No se repetirá la solicitud.");
const compareStructure=createButton({label:"Comparar operación con Firestore",disabled:true,onPress:()=>void compareStructuralEvidence()});
const discardStructure=createButton({label:"Retirar evidencia estructural",variant:"danger",disabled:true,onPress:()=>void discardStructuralEvidence()});
const closeStructurePanel=createButton({label:"Cerrar revisión estructural",onPress:()=>{if(!busy){clearStructuralEvidence();refreshLocalControls();returnFocus(consultStructures.element);}}});
const structureActions=document.createElement("div");structureActions.className="if-ws-editor-tools";structureActions.append(compareStructure.element,discardStructure.element,closeStructurePanel.element);
const structureHeading=document.createElement("h3");structureHeading.textContent="Operaciones sin confirmar";
structurePanel.append(structureHeading,structurePick,structureNote,structureExport,structureLabel,structureActions);
structurePick.addEventListener("change",()=>{resetStructureComparison();refreshLocalControls();});
structureConsent.addEventListener("change",()=>refreshLocalControls());
function resetStructureComparison(){
 structurePreview=null;structureConsent.checked=false;structureExport.value="";structureNote.textContent="Seleccione una operación y compare con una lectura actual.";
}
function clearStructuralEvidence(){
 structureEntries=[];structurePick.replaceChildren();resetStructureComparison();structurePanel.hidden=true;
}
function canInspectStructure(){
 return !!active?.journal&&localEnabled&&!busy&&!privacyReview&&!stagedRecovery&&!revocationEvidence&&!structuralRecovery&&!review&&!dirty(active)&&active.ui.isReady()&&!active.controller.status().saving;
}
function renderStructuralEntries(entries){
 clearStructuralEvidence();structureEntries=entries;structurePanel.hidden=false;
 entries.forEach((e,i)=>{const option=document.createElement("option");option.value=String(i);option.textContent=e.evidence.operation.intent.kind+" · "+new Date(e.updatedAt).toLocaleString();structurePick.append(option);});
 structureNote.textContent=entries.length?"Seleccione una operación y compare con una lectura actual.":"No hay operaciones estructurales locales pendientes.";
}
async function listStructuralEvidence(){
 if(!canInspectStructure())return;
 const state=active;setBusy(true);clearLocalEvidence();
 try{renderStructuralEntries(await state.journal.listStructures(state.pageId));}
 catch{clearStructuralEvidence();localMessage.textContent="No se pudo consultar la evidencia estructural.";}
 finally{setBusy(false);focusReview(structurePanel);}
}
async function readStructuralEvidence(state,selected){
 const entries=await state.journal.listStructures(state.pageId);
 const entry=entries.find(e=>e.sessionId===selected.sessionId&&e.versionId===selected.versionId&&e.revision===selected.revision);
 if(!entry)throw Error("La evidencia cambió.");
 const page=await api("/api/page/"+state.pageId);
 return {entry,page,comparison:compareLocalStructure(entry.evidence,page,scope)};
}
function displayStructuralComparison(result,message=""){
 structurePreview=result;structureConsent.checked=false;
 const labels={matchesApplied:"La estructura actual coincide con el resultado esperado y la identidad de operación.",matchesBase:"La estructura coincide con la base; no prueba que la operación no se ejecutó.",different:"La estructura actual es diferente; no se puede confirmar el resultado anterior.",unavailable:"No hay lectura autorizada para comparar."};
 structureNote.textContent=(message?message+" ":"")+labels[result.comparison.state]+" No se reenviará ninguna solicitud.";
 structureExport.value=JSON.stringify(result.entry,null,2);
}
async function compareStructuralEvidence(){
 const selected=structureEntries[Number(structurePick.value)];if(!selected||!canInspectStructure())return;
 const state=active;setBusy(true);resetStructureComparison();
 try{displayStructuralComparison(await readStructuralEvidence(state,selected));}
 catch{structureNote.textContent="No se pudo comparar. Consulte de nuevo el registro.";}
 finally{setBusy(false);}
}
async function discardStructuralEvidence(){
 if(!canInspectStructure()||!structurePreview||!structureConsent.checked||structurePreview.comparison.state==="unavailable")return;
 const state=active,previous=structurePreview;setBusy(true);
 try{
  const fresh=await readStructuralEvidence(state,previous.entry);
  if(!equal(previous,fresh)){displayStructuralComparison(fresh,"La lectura cambió. Revise nuevamente.");return;}
  const e=fresh.entry;
  if(await state.journal.removeStructure({pageId:e.pageId,sourceSessionId:e.sessionId,expectedRevision:e.revision,expectedVersionId:e.versionId,reason:"discardReviewed"})!==true)throw Error("Eliminación no confirmada.");
  renderStructuralEntries(await state.journal.listStructures(state.pageId));
  localMessage.textContent="Evidencia estructural retirada. No se modificó Firestore.";
 }catch{resetStructureComparison();structureNote.textContent="No se confirmó el retiro. Consulte de nuevo el registro.";}
 finally{setBusy(false);}
}
const privacyButton=createButton({label:"Privacidad de copias locales",onPress:()=>void openPrivacy()});
const revokedPanel=document.createElement("section");revokedPanel.hidden=true;revokedPanel.setAttribute("aria-label","Salida de recuperación revocada");revokedPanel.className="if-ws-persistent-review";
const revokedNotice=document.createElement("p");revokedNotice.textContent="La copia puede haber sido eliminada en otra pestaña. Esta evidencia solo está en memoria. Copie el JSON antes de continuar; no se garantiza que sobreviva al cierre.";
const revokedExport=document.createElement("textarea");revokedExport.readOnly=true;revokedExport.rows=6;revokedExport.className="if-ui-input";revokedExport.setAttribute("aria-label","Evidencia de emergencia");
const revokedConsent=document.createElement("input");revokedConsent.type="checkbox";revokedConsent.id="revoked-consent";revokedConsent.setAttribute("aria-label","He revisado la evidencia de emergencia");
const revokedLabel=document.createElement("label");revokedLabel.htmlFor=revokedConsent.id;revokedLabel.append(revokedConsent," He revisado la evidencia; entiendo que continuar liberará esta copia de emergencia.");
const continueRevoked=createButton({label:"Continuar sin recuperación local",disabled:true,onPress:()=>resumeWithoutLocal()});
revokedConsent.addEventListener("change",()=>refreshLocalControls());
revokedPanel.append(revokedNotice,revokedExport,revokedLabel,continueRevoked.element);
function resumeWithoutLocal(){
 if(busy||!revocationEvidence||!revokedConsent.checked)return;
 revocationEvidence=null;revokedExport.value="";revokedConsent.checked=false;revokedPanel.hidden=true;
 localStatus.textContent="Recuperación local desactivada. Los cambios del editor se conservan.";
 localMessage.textContent="Puede guardar explícitamente o activar de nuevo la recuperación local.";
 // Do not resume remote autosave automatically after emergency review.
 automatic.checked=false;setBusy(false);returnFocus(save.element);
}
// Normal controls stay compact. Failure actions and detailed reviews are
// separate; never hide emergency evidence behind an optional disclosure.
const localActions=document.createElement("div");localActions.className="if-ws-editor-tools if-ws-local-main-actions";localActions.append(enableLocal.element,privacyButton.element);
const recoveryActions=document.createElement("div");recoveryActions.className="if-ws-editor-tools if-ws-local-consult-actions";recoveryActions.append(consultLocal.element,consultStructures.element,candidateList.element);
const failureActions=document.createElement("div");failureActions.className="if-ws-editor-tools if-ws-local-failure-actions";failureActions.hidden=true;failureActions.append(retryLocal.element,candidateRetry.element,candidateRelease.element,suspendLocal.element);
function returnFocus(element){if(element&&!element.disabled&&!element.hidden&&element.getClientRects().length){element.focus();return true;}return false;}
function focusReview(panel){if(panel.hidden||document.visibilityState==="hidden")return;const heading=panel.querySelector("h3");if(heading){heading.tabIndex=-1;returnFocus(heading);}}
function focusAfterRecovery(){if(!returnFocus(reviewLocal.element))returnFocus(consultLocal.element);}
function setStatus(element,message){if(element.textContent!==message)element.textContent=message;}
const privacyPanel=document.createElement("section");privacyPanel.hidden=true;privacyPanel.className="if-ws-persistent-review";privacyPanel.setAttribute("aria-label","Privacidad de recuperación local");
const privacyHeading=document.createElement("h3");privacyHeading.textContent="Copias de esta cuenta en este navegador";
const privacyTarget=document.createElement("select");privacyTarget.className="if-ui-input";privacyTarget.setAttribute("aria-label","Alcance de privacidad local");
for(const [value,label] of [["account","Toda la cuenta de prueba"],["scope","Proyecto de prueba actual"]]){const option=document.createElement("option");option.value=value;option.textContent=label;privacyTarget.append(option);}
const privacyNote=document.createElement("p");privacyNote.setAttribute("role","status");
const privacyExport=document.createElement("textarea");privacyExport.readOnly=true;privacyExport.rows=6;privacyExport.className="if-ui-input";privacyExport.setAttribute("aria-label","Exportación de evidencia local");
const privacyConsent=document.createElement("input");privacyConsent.type="checkbox";privacyConsent.id="local-privacy-consent";privacyConsent.setAttribute("aria-label","Confirmo mi decisión sobre todas las copias indicadas");
const privacyLabel=document.createElement("label");privacyLabel.htmlFor=privacyConsent.id;privacyLabel.append(privacyConsent," Confirmo mi decisión sobre todas las copias indicadas. Eliminar puede perder borradores no guardados.");
const retainPrivacy=createButton({label:"Desactivar y conservar copias",disabled:true,onPress:()=>void finishPrivacy("retain")});
const purgePrivacy=createButton({label:"Eliminar copias del alcance",variant:"danger",disabled:true,onPress:()=>void finishPrivacy("purge")});
const cancelPrivacy=createButton({label:"Cancelar gestión de privacidad",onPress:()=>void closePrivacy()});
const privacyActions=document.createElement("div");privacyActions.className="if-ws-editor-tools";privacyActions.append(retainPrivacy.element,purgePrivacy.element,cancelPrivacy.element);
privacyPanel.append(privacyHeading,privacyTarget,privacyNote,privacyExport,privacyLabel,privacyActions);
privacyTarget.addEventListener("change",()=>void refreshPrivacy());
privacyConsent.addEventListener("change",()=>refreshLocalControls());
async function openLocalPort(){
 if(localPort)return;
 const port=await openIndexedDraftJournalPort();
 try{localLifecycle=createLocalDraftLifecycle({port,uid:"alice-fixture",isAuthorized:(uid,target)=>uid==="alice-fixture"&&(target.kind==="account"||target.kind==="scope"&&equal(target.scope,scope))});localPort=port;}
 catch(error){port.close();throw error;}
}
function releaseLocalPort(){
 consentDeferred=false;
 localLifecycle?.close();localLifecycle=null;localPort?.close();localPort=null;localEpoch=null;
}
function privacyAvailable(){return !!active&&!active.candidateFallback&&!busy&&!revocationEvidence&&!structuralRecovery&&!stagedRecovery&&!review&&!active.controller.status().saving&&!dirty(active)&&active.ui.isReady();}
function targetPrivacy(){return privacyTarget.value==="scope"?{kind:"scope",scope}:{kind:"account"};}
function presentPrivacy(result){
 privacyReview=result;privacyConsent.checked=false;privacyPanel.hidden=false;
 const count=result.plan.entries.reduce((n,e)=>n+e.blocks,0);
 privacyNote.textContent=result.plan.entries.length+" copia(s), "+count+" bloque(s). Copie la evidencia antes de eliminar. La desactivación revoca las autorizaciones anteriores de esta cuenta en el navegador, incluso si elimina solo un proyecto.";
 privacyExport.value=JSON.stringify({format:"workspace-local-evidence",schemaVersion:1,evidence:result.evidence},null,2);
}
async function openPrivacy(){
 if(!privacyAvailable()||privacyReview)return;
 setBusy(true);
 try{
  await openLocalPort();
  if(active.local&&!await active.local.flush())throw Error("Copia pendiente.");
  if(active.candidate&&!await active.candidate.flush())throw Error("Candidato pendiente.");
  privacyTarget.value="account";const result=await localLifecycle.preview(targetPrivacy());clearLocalEvidence();presentPrivacy(result);
 }catch{localMessage.textContent="No se pudo revisar la privacidad. Guarde o copie los cambios pendientes antes de continuar.";if(!localEnabled)releaseLocalPort();}
 finally{setBusy(false);focusReview(privacyPanel);}
}
async function refreshPrivacy(){
 if(busy||!privacyReview||!localLifecycle)return;
 setBusy(true);privacyConsent.checked=false;
 try{presentPrivacy(await localLifecycle.preview(targetPrivacy()));}
 catch{privacyReview=null;privacyPanel.hidden=true;privacyExport.value="";if(!localEnabled)releaseLocalPort();localMessage.textContent="No se pudo revisar el alcance seleccionado.";}
 finally{setBusy(false);if(!privacyPanel.hidden)returnFocus(privacyTarget);else returnFocus(privacyButton.element);}
}
function clearPrivacy(){
 privacyReview=null;privacyPanel.hidden=true;privacyConsent.checked=false;privacyExport.value="";privacyNote.textContent="";
}
function closePrivacy(){
 if(busy)return;
 clearPrivacy();if(!localEnabled)releaseLocalPort();setBusy(false);returnFocus(privacyButton.element);
}
async function finishPrivacy(choice){
 if(busy||!privacyReview||!privacyConsent.checked||!localLifecycle||!active||active.candidateFallback||dirty(active)||active.controller.status().saving)return;
 const previous=privacyReview,state=active;setBusy(true);
 try{
  if(state.local&&!await state.local.flush())throw Error("Copia pendiente.");
  if(state.candidate&&!await state.candidate.flush())throw Error("Candidato pendiente.");
  const fresh=await localLifecycle.preview(previous.plan.target);
  if(!equal(previous.plan,fresh.plan)){presentPrivacy(fresh);privacyNote.textContent="Las copias cambiaron. Revise nuevamente. "+privacyNote.textContent;return;}
  if(state.candidate&&!state.candidate.canDetach()||state.local&&!state.local.canDetach())throw Error("Captura no asentada.");
  const result=await localLifecycle.finalize(previous.plan,{choice,confirmed:true});
  if(result.status!=="confirmed")throw Error("Decisión no confirmada.");
  // The epoch is now invalid. Never attempt to flush into it.
  if(state.candidate&&!state.candidate.detachSettled())throw Error("No se pudo cerrar el candidato.");
  state.candidate=null;candidateStatus.textContent="Captura de candidatos desactivada.";
  if(state.local&&!state.local.detachSettled())throw Error("No se pudo cerrar la captura.");
  state.journal?.close();state.journal=null;state.local=null;localEnabled=false;releaseLocalPort();clearPrivacy();clearLocalEvidence();
  localStatus.textContent="Recuperación local desactivada. Autorizaciones anteriores revocadas.";
  localMessage.textContent=choice==="purge"?"Copias del alcance eliminadas: "+result.removed+". No se modificó Firestore.":"Copias conservadas. Captura local desactivada.";
 }catch{privacyConsent.checked=false;privacyNote.textContent="No se confirmó el cierre completo. Revise las copias nuevamente; no se realizará un reintento automático.";}
 finally{setBusy(false);if(privacyPanel.hidden)returnFocus(enableLocal.element);else focusReview(privacyPanel);}
}
function captureFailed(state){return !!state&&(!!state.candidateFallback||state.candidate?.status().state==="error"||state.local?.status().state==="error");}
async function stopFailedCapture(){
 if(busy||!localEnabled||!captureFailed(active)||privacyReview||revocationEvidence||structuralRecovery||stagedRecovery||review||!active.ui.isReady()||active.controller.status().saving)return;
 const state=active;setBusy(true);
 try{await suspendCapture(state,false);}
 catch{localMessage.textContent="No se pudo cerrar la captura. Conserve la evidencia y vuelva a revisar.";}
 finally{setBusy(false);if(revocationEvidence)focusReview(revokedPanel);}
}
async function suspendCapture(state,revoked){
 const evidence=state.local?await state.local.suspendRevoked():state.controller.pendingSnapshot();
 const candidates=state.candidate?await state.candidate.suspendRevoked():[];
 const emergency={schemaVersion:1,kind:revoked?"revoked-local-session":"failed-local-session",pageId:state.pageId,pending:evidence,editor:dirty(state)?state.model.snapshot():null,candidates,candidateFallback:state.candidateFallback??null};
 state.candidate=null;state.candidateFallback=null;candidateFallback.value="";candidateFallback.hidden=true;candidateStatus.textContent="Captura de candidatos desactivada.";
 state.journal?.close();state.journal=null;state.local=null;localEnabled=false;releaseLocalPort();clearLocalEvidence();
 localStatus.textContent=revoked?"Autorización local revocada. La captura anterior no puede escribir.":"Captura detenida en esta pestaña. No se revocaron otras sesiones.";
 if(evidence.blocks.length||emergency.editor||candidates.length||emergency.candidateFallback){
  revocationEvidence=emergency;revokedExport.value=JSON.stringify(emergency,null,2);revokedConsent.checked=false;revokedPanel.hidden=false;
  automatic.checked=false;localMessage.textContent="Revise la evidencia de emergencia antes de continuar.";
 }
}
function consentSafe(){
 return !!active&&!busy&&!privacyReview&&!stagedRecovery&&!structuralRecovery&&active.ui.isReady()&&!active.controller.status().saving;
}
function scheduleDeferredConsent(){
 if(!consentDeferred||consentScheduled||checkingConsent||!localEnabled||!consentSafe())return;
 consentScheduled=true;queueMicrotask(()=>{consentScheduled=false;if(consentDeferred&&consentSafe())void checkLocalConsent();});
}
async function checkLocalConsent(){
 if(!localEnabled||!localLifecycle)return;
 if(checkingConsent||!consentSafe()){consentDeferred=true;active?.candidate?.holdEvidence(true);reconcileScheduling();return;}
 const lifecycle=localLifecycle,state=active;checkingConsent=true;consentDeferred=false;
 state.candidate?.holdEvidence(true);reconcileScheduling();
 try{
  const policy=await lifecycle.inspect();
  if(lifecycle!==localLifecycle||!localEnabled)return;
  if(state!==active||!consentSafe()){consentDeferred=true;active?.candidate?.holdEvidence(true);return;}
  if(!policy.enabled||policy.epoch!==localEpoch){
   setBusy(true);
   try{await suspendCapture(state,true);}
   finally{setBusy(false);if(revocationEvidence)focusReview(revokedPanel);}
  }else if(!consentDeferred){state.candidate?.holdEvidence(false);}
 }catch{/* A failed policy read is not evidence of revocation. Retry on a new focus or visibility event, not in a loop. */}
 finally{checkingConsent=false;reconcileScheduling();scheduleDeferredConsent();}
}

const recoveryPick=document.createElement("select");recoveryPick.className="if-ui-input";recoveryPick.setAttribute("aria-label","Borrador de sesión anterior");recoveryPick.hidden=true;
const reviewLocal=createButton({label:"Comparar borrador recuperado",disabled:true,onPress:()=>void previewLocal()});
const restoreLocal=createButton({label:"Incorporar borrador al editor",disabled:true,onPress:()=>void stageLocal()});
const saveRecovered=createButton({label:"Guardar borrador recuperado",variant:"primary",disabled:true,onPress:()=>void commitLocal()});
const cancelRecovered=createButton({label:"Cancelar incorporación",disabled:true,onPress:()=>void cancelLocal()});
const comparisonLocal=document.createElement("section");comparisonLocal.className="if-ws-persistent-review";comparisonLocal.hidden=true;comparisonLocal.setAttribute("aria-label","Comparación de recuperación local");
const reviewNote=document.createElement("p");reviewNote.setAttribute("role","status");
const localVersions=document.createElement("div");localVersions.className="if-ws-persistent-versions";
function recoveryColumn(label){
 const section=document.createElement("section"),title=document.createElement("h3"),pre=document.createElement("pre"),details=document.createElement("details"),summary=document.createElement("summary"),exact=document.createElement("pre");
 title.textContent=label;pre.setAttribute("aria-label",label);summary.textContent="Ver formato y datos exactos";details.append(summary,exact);section.append(title,pre,details);localVersions.append(section);
 return {text:pre,exact};
}
const recoveredVersion=recoveryColumn("Borrador recuperado"),storedVersion=recoveryColumn("Versión remota actual");
const reviewActions=document.createElement("div");reviewActions.className="if-ws-editor-tools";reviewActions.append(restoreLocal.element,saveRecovered.element,cancelRecovered.element);
const comparisonHeading=document.createElement("h3");comparisonHeading.textContent="Revisar antes de incorporar";
const closeComparison=createButton({label:"Cerrar comparación local",variant:"ghost",onPress:()=>{if(!busy&&!stagedRecovery){clearLocalPreview();refreshLocalControls();returnFocus(reviewLocal.element);}}});
reviewActions.append(closeComparison.element);comparisonLocal.append(comparisonHeading,reviewNote,localVersions,reviewActions);
const reviewDiscard=createButton({label:"Revisar eliminación de copia local",disabled:true,onPress:()=>void previewDiscard()});
const discardPanel=document.createElement("section");discardPanel.hidden=true;discardPanel.setAttribute("aria-label","Revisión de eliminación local");discardPanel.className="if-ws-persistent-review";
const discardTitle=document.createElement("h3");discardTitle.textContent="Eliminar copia completa de la sesión";
const discardNote=document.createElement("p");discardNote.setAttribute("role","status");
const discardBlocks=document.createElement("div");
const discardExact=document.createElement("textarea");discardExact.readOnly=true;discardExact.rows=5;discardExact.className="if-ui-input";discardExact.setAttribute("aria-label","Copia completa para conservar");
const consentDiscard=document.createElement("input");consentDiscard.type="checkbox";consentDiscard.id="discard-local-consent";consentDiscard.setAttribute("aria-label","Confirmo eliminar toda esta copia local");
const consentLabel=document.createElement("label");consentLabel.htmlFor=consentDiscard.id;consentLabel.append(consentDiscard," Confirmo eliminar toda esta copia local, incluidos los bloques que no estén guardados.");
const confirmDiscard=createButton({label:"Eliminar copia local",variant:"danger",disabled:true,onPress:()=>void deleteReviewedLocal()});
const cancelDiscard=createButton({label:"Conservar copia local",onPress:()=>{if(!busy){clearDiscardPreview();refreshLocalControls();returnFocus(reviewDiscard.element);}}});
const discardActions=document.createElement("div");discardActions.className="if-ws-editor-tools";discardActions.append(confirmDiscard.element,cancelDiscard.element);
discardPanel.append(discardTitle,discardNote,discardBlocks,discardExact,consentLabel,discardActions);
const draftPanel=document.createElement("section");draftPanel.hidden=true;draftPanel.className="if-ws-persistent-review";draftPanel.setAttribute("aria-label","Copias de borradores locales");
const draftHeading=document.createElement("h3");draftHeading.textContent="Borradores de esta página";
const draftActions=document.createElement("div");draftActions.className="if-ws-editor-tools";
const closeDraftPanel=createButton({label:"Cerrar borradores locales",variant:"ghost",onPress:()=>{if(!busy&&!stagedRecovery){clearLocalEvidence();refreshLocalControls();returnFocus(consultLocal.element);}}});
draftActions.append(reviewLocal.element,reviewDiscard.element,closeDraftPanel.element);
draftPanel.append(draftHeading,recoveryPick,draftActions,evidenceBox);
revokedPanel.classList.add("if-ws-local-emergency");
const revokedHeading=document.createElement("h3");revokedHeading.textContent="Evidencia de emergencia";revokedPanel.prepend(revokedHeading);
for(const label of [candidateLabel,structureLabel,privacyLabel,revokedLabel,consentLabel])label.classList.add("if-ws-local-consent");
localPanel.append(localHeading,localNotice,localActions,localStatus,candidateStatus,localMessage,revokedPanel,failureActions,candidateFallback,recoveryActions,draftPanel,comparisonLocal,discardPanel,privacyPanel,structurePanel,candidatePanel);
root.insertBefore(localPanel,host);
// WebKit QA: after a real width change the candidate review may retain
// its previous scrollable overflow even when every child has been laid
// out at the new width. The isolation run proved that invalidating an
// unfocused descriptive child restores the correct overflow. Do this
// once per width change, only for that symptom, in a coalesced frame.
// No clipping, scrolling, rebuilding controls, or altering evidence.
const recoveryLayoutLife=createScopeLifecycle();
function refreshCandidateOverflow(){
 if(candidatePanel.hidden||!candidatePanel.isConnected)return;
 const html=document.documentElement;
 if(candidatePanel.scrollWidth<=candidatePanel.clientWidth+1)return;
 const bounds=candidatePanel.getBoundingClientRect();
 const children=[...candidatePanel.children].filter(el=>el.getClientRects().length);
 if(children.some(el=>{const r=el.getBoundingClientRect();return r.left<bounds.left-1||r.right>bounds.right+1;}))return;
 const selection=document.getSelection();
 const note=[candidateNote,candidateHeading].find(el=>el.getClientRects().length&&!el.contains(document.activeElement)&&!selection?.containsNode(el,true));
 if(!note)return;
 const previous=note.style.getPropertyValue("display"),priority=note.style.getPropertyPriority("display");
 try{note.style.setProperty("display","none","important");void html.scrollWidth;}
 finally{if(previous)note.style.setProperty("display",previous,priority);else note.style.removeProperty("display");void html.scrollWidth;}
}
observeWidth(localPanel,refreshCandidateOverflow,recoveryLayoutLife);
recoveryLayoutLife.listen(window,"pagehide",event=>{if(!event.persisted)recoveryLayoutLife.dispose();});
consentDiscard.addEventListener("change",refreshLocalControls);
recoveryPick.addEventListener("change",()=>{if(!stagedRecovery){clearLocalPreview();clearDiscardPreview();refreshLocalControls();}});
function clearDiscardPreview(){
 discardPreview=null;discardPanel.hidden=true;discardNote.textContent="";discardBlocks.replaceChildren();discardExact.value="";consentDiscard.checked=false;
}
function showDiscardPreview(plan,entry){
 discardPreview=plan;discardPanel.hidden=false;consentDiscard.checked=false;
 discardNote.textContent=plan.remaining?"Esta copia contiene "+plan.remaining+" bloque(s) cuyo borrador no coincide con una versión guardada disponible. Eliminarla podría perder trabajo.":"Todos los borradores de esta copia coinciden con el contenido guardado en la lectura actual.";
 discardNote.textContent+=" Puede copiar el contenido exacto antes de eliminar. Una sesión anterior también podría estar abierta en otra pestaña.";
 const labels={alreadyPresent:"Contenido presente",sameBase:"Borrador no guardado",differentBase:"Versión remota distinta",unavailable:"Bloque no disponible",incompatible:"Bloque incompatible"};
 discardBlocks.replaceChildren(...plan.comparisons.map(c=>{
  const section=document.createElement("details"),summary=document.createElement("summary"),pre=document.createElement("pre");
  summary.textContent="Bloque "+c.blockId+" · "+labels[c.state];pre.textContent=JSON.stringify({borrador:c.source.draft,base:c.source.confirmed,operacionOriginal:c.source.originalOperation,versionGuardada:c.current},null,2);
  section.append(summary,pre);return section;
 }));
 discardExact.value=JSON.stringify(entry,null,2);
}
async function freshDiscard(state,selection){
 const entries=await state.journal.list(state.pageId);
 const source=entries.find(e=>e.sessionId===selection.sessionId&&e.versionId===selection.versionId&&e.revision===selection.revision);
 if(!source||source.sessionId===state.localSessionId)throw Error("La copia local cambió.");
 const page=await api("/api/page/"+state.pageId);
 return {source,plan:previewJournalDiscard({entry:source,page,scope,currentSessionId:state.localSessionId})};
}
async function previewDiscard(){
 const selection=chosenLocal();if(!selection||!canReviewLocal()||stagedRecovery)return;
 const state=active;setBusy(true);clearLocalPreview();clearDiscardPreview();
 try{const {source,plan}=await freshDiscard(state,selection);showDiscardPreview(plan,source);}
 catch{localMessage.textContent="No se pudo revisar la copia. Consulte los borradores de nuevo.";}
 finally{setBusy(false);if(!discardPanel.hidden)focusReview(discardPanel);}
}
async function deleteReviewedLocal(){
 if(!discardPreview||!consentDiscard.checked||!canReviewLocal()||stagedRecovery)return;
 const previous=discardPreview,state=active;setBusy(true);
 try{
  const {source,plan}=await freshDiscard(state,previous);
  if(!sameJournalRecovery(previous,plan)){showDiscardPreview(plan,source);discardNote.textContent="La versión guardada cambió. Revise nuevamente. "+discardNote.textContent;return;}
  const command=reviewedJournalDiscard(previous,plan,{confirmed:consentDiscard.checked});
  if(await state.journal.remove(command)!==true)throw Error("Eliminación no confirmada.");
  // Reload actual entries, not stale DOM; never report remote modification.
  clearLocalEvidence();
  try{renderLocalEntries(state,await state.journal.list(state.pageId));}
  catch{clearLocalEvidence();}
  localMessage.textContent="Copia local eliminada. No se modificó Firestore.";
 }catch{clearDiscardPreview();localMessage.textContent="No se confirmó la eliminación. Consulte las copias nuevamente.";}
 finally{setBusy(false);}
}
function clearLocalPreview(){
 localPreview=null;comparisonLocal.hidden=true;reviewNote.textContent="";
 recoveredVersion.text.textContent=recoveredVersion.exact.textContent=storedVersion.text.textContent=storedVersion.exact.textContent="";
}
function showLocalPreview(preview,message){
 localPreview=preview;comparisonLocal.hidden=false;
 present(recoveredVersion,preview.comparison.source.draft);
 if(preview.comparison.current)present(storedVersion,preview.comparison.current.payload);
 else {storedVersion.text.textContent="Bloque no disponible.";storedVersion.exact.textContent="";}
 const labels={sameBase:"La base coincide.",differentBase:"La versión guardada cambió desde el borrador.",alreadyPresent:"El contenido ya está guardado.",unavailable:"Bloque no disponible.",incompatible:"El contenido no es compatible."};
 reviewNote.textContent=(message?message+" ":"")+labels[preview.comparison.state]+" No se escribirá nada hasta confirmar el guardado.";
}
function chosenLocal(){return localEntries[Number(recoveryPick.value)]??null;}
function canReviewLocal(){return !!active&&localEnabled&&!!active.journal&&!busy&&!revocationEvidence&&!stagedRecovery&&!privacyReview&&!structuralRecovery&&!review&&!active.controller.status().saving&&!dirty(active)&&active.ui.isReady();}
async function freshLocal(state,selection){
 const entries=await state.journal.list(state.pageId);
 const source=entries.find(e=>e.sessionId===selection.sessionId&&e.versionId===selection.versionId&&e.revision===selection.revision);
 if(!source||source.sessionId===state.localSessionId)throw Error("La copia local cambió.");
 const page=await api("/api/page/"+state.pageId);
 return {page,preview:previewJournalRecovery({entry:source,blockId:selection.blockId,page,scope})};
}
async function previewLocal(){
 const selection=chosenLocal();if(!selection||!canReviewLocal()||stagedRecovery)return;
 const state=active;setBusy(true);clearLocalPreview();clearDiscardPreview();
 try{const {preview}=await freshLocal(state,selection);showLocalPreview(preview);}
 catch{localMessage.textContent="No se pudo comparar. Consulte las copias de nuevo.";}
 finally{setBusy(false);if(!comparisonLocal.hidden)focusReview(comparisonLocal);}
}
async function stageLocal(){
 if(!localPreview?.comparison.canStage||!canReviewLocal()||stagedRecovery)return;
 const previous=localPreview,original=active;setBusy(true);clearDiscardPreview();
 try{
  const {page,preview}=await freshLocal(original,previous);
  if(!sameJournalRecovery(previous,preview)){showLocalPreview(preview,"Las versiones cambiaron. Revise nuevamente.");return;}
  let state=original;
  // Refresh the entire confirmed page if the editor's base has changed.
  const records=[...state.baseline.values()].map(canonical);
  if(page.structureRevision!==state.structureRevision||page.blocks.length!==records.length||page.blocks.some(b=>!equal(records.find(r=>r.id===b.id),canonical(b)))){
   await mount(build(page));state=active;
   if(!state.journal)throw Error("Copia local no disponible.");
  }
  const c=preview.comparison,d=c.source;
  if(!state.controller.stageReviewed(d.blockId,{expectedRevision:c.current.revision,expectedPayload:c.current.payload,payload:d.draft,excludedOperationId:d.originalOperation?.operationId??null}))throw Error("No se pudo preparar.");
  stagedRecovery={state,preview,ready:false};
  // Show cancellation even if model update or projection subsequently fails.
  showLocalPreview(preview,"Incorporación pendiente de sincronización.");
  state.model.update(d.blockId,d.draft);
  if(!state.ui.resync())throw Error("No se pudo sincronizar el editor.");
  stagedRecovery.ready=true;
  showLocalPreview(preview,"Borrador incorporado sin guardar.");
  localMessage.textContent="Borrador incorporado al editor. Confirme el guardado o cancele.";
 }catch{if(stagedRecovery){showDraft("Recuperación pendiente. La copia original se conserva.");showLocalPreview(stagedRecovery.preview,"No se sincronizó el editor. Cancele la incorporación para recuperar la versión guardada.");}localMessage.textContent="No se pudo incorporar completamente. La evidencia original se conserva.";}
 finally{setBusy(false);if(stagedRecovery){if(!returnFocus(stagedRecovery.ready?saveRecovered.element:cancelRecovered.element))focusReview(comparisonLocal);}else if(!comparisonLocal.hidden)focusReview(comparisonLocal);}
}
async function commitLocal(){
 const staged=stagedRecovery;if(busy||!staged?.ready||active!==staged.state||!active.ui.isReady())return;
 const state=active,old=staged.preview;setBusy(true);
 try{
  const {preview}=await freshLocal(state,old);
  if(!sameJournalRecovery(old,preview)){localMessage.textContent="Las versiones cambiaron. Cancele la incorporación y vuelva a comparar.";return;}
  const c=state.controller.comparison(old.blockId);
  if(c.state!=="reviewed"||!equal(c.draft,old.comparison.source.draft)||!equal(state.model.get(old.blockId)?.payload,c.draft))throw Error("Borrador distinto.");
  const confirmed=await state.controller.applyReviewed(old.blockId);
  stagedRecovery=null;clearLocalPreview();
  if(!confirmed){showDraft("Guardado no confirmado. Borrador conservado; copie y compare antes de recargar.");localMessage.textContent="La copia original se conserva.";return;}
  updateBases(state);copy.hidden=true;localMessage.textContent="Borrador recuperado guardado. La copia original se conserva para revisión.";
  feedback.textContent="Contenido guardado en el emulador.";
 }catch{localMessage.textContent="No se pudo guardar. La evidencia original se conserva.";}
 finally{updateReviewButton();setBusy(false);if(!stagedRecovery)focusAfterRecovery();}
}
async function cancelLocal(){
 const staged=stagedRecovery;if(busy||!staged||active!==staged.state)return;
 const state=active,id=staged.preview.blockId;setBusy(true);
 try{
  const c=state.controller.comparison(id);
  staged.ready=false;
  if(c.state!=="reviewed")throw Error("No se pudo cancelar.");
  // Preserve the controller's reviewed draft until both model and view
  // have returned to the confirmed payload. A failed resync is retryable.
  state.model.update(id,c.confirmed.payload);
  if(!state.ui.resync())throw Error("Vista no sincronizada.");
  if(!state.controller.discardReviewed(id))throw Error("No se pudo cancelar.");
  stagedRecovery=null;clearLocalPreview();copy.hidden=true;
  localMessage.textContent="Incorporación cancelada. La copia original se conserva.";
 }catch{showDraft("No se pudo cancelar completamente. Conserve la evidencia y reintente la cancelación.");}
 finally{setBusy(false);if(stagedRecovery)returnFocus(cancelRecovered.element);else focusAfterRecovery();}
}
function localState(state,status){
 if(active!==state||!localEnabled)return;
 const messages={empty:"Sin borradores locales pendientes.",pending:"Preparando copia local…",protected:"Borrador conservado en este dispositivo.",error:"Copia local no confirmada. Conserve o copie su borrador.",closed:"Copia local cerrada.",revoking:"Suspendiendo captura local…"};
 setStatus(localStatus,messages[status.state]+(status.retainedBlocks?" Hay evidencia pendiente de revisión.":""));
 refreshLocalControls();
}
function refreshLocalControls(){
 const localError=active?.local?.status().state==="error",candidateError=active?.candidate?.status().state==="error",fallback=!!active?.candidateFallback;
 recoveryActions.hidden=!localEnabled||!!revocationEvidence||!!privacyReview||!!stagedRecovery;
 if(stagedRecovery)draftPanel.hidden=true;
 localActions.hidden=!!privacyReview||!!revocationEvidence||!!stagedRecovery;
 candidateStatus.hidden=!localEnabled&&!fallback;
 retryLocal.element.hidden=!localError;candidateRetry.element.hidden=!candidateError;candidateRelease.element.hidden=!fallback;
 suspendLocal.element.hidden=!captureFailed(active);failureActions.hidden=!captureFailed(active)||!!revocationEvidence;
 privacyButton.element.hidden=!!privacyReview||!!revocationEvidence;
 reviewLocal.element.hidden=!chosenLocal();reviewDiscard.element.hidden=!chosenLocal();
 candidatePick.hidden=!candidateEntries.length;candidateText.hidden=!candidateEntries.length;candidateLabel.hidden=!candidateEntries.length;candidateRemove.element.hidden=!candidateEntries.length;
 structurePick.hidden=!structureEntries.length;structureExport.hidden=!structurePreview;structureLabel.hidden=!structurePreview;compareStructure.element.hidden=!structureEntries.length;discardStructure.element.hidden=!structurePreview;
 closeCandidatePanel.update({disabled:busy});closeDraftPanel.update({disabled:busy||!!stagedRecovery});closeComparison.element.hidden=!!stagedRecovery;closeComparison.update({disabled:busy});
 enableLocal.update({label:localEnabled?"Gestionar desactivación local":"Activar recuperación local",variant:localEnabled?"secondary":"primary",disabled:busy||!!privacyReview||!!structuralRecovery||!active||!!active.controller.status().saving});
 privacyButton.update({disabled:!!privacyReview||!privacyAvailable()});
 privacyTarget.disabled=busy;privacyConsent.disabled=busy;
 retainPrivacy.update({disabled:busy||!privacyReview||privacyReview.plan.target.kind!=="account"||!privacyConsent.checked});
 purgePrivacy.update({disabled:busy||!privacyReview||!privacyConsent.checked});
 cancelPrivacy.update({disabled:busy});
 consultLocal.update({disabled:busy||!!structuralRecovery||!localEnabled||!active?.journal});
 retryLocal.update({disabled:busy||!localEnabled||active?.local?.status().state!=="error"});
 const locked=!!stagedRecovery||!!privacyReview||!!revocationEvidence;
 continueRevoked.update({disabled:busy||!revocationEvidence||!revokedConsent.checked});revokedConsent.disabled=busy;
 if(revocationEvidence){retryLocal.update({disabled:true});privacyButton.update({disabled:true});}
 if(locked){enableLocal.update({disabled:true});consultLocal.update({disabled:true});}
 recoveryPick.disabled=busy||locked;
 reviewLocal.update({disabled:locked||!chosenLocal()||!canReviewLocal()});
 restoreLocal.update({disabled:locked||!localPreview?.comparison.canStage||!canReviewLocal()});
 saveRecovered.update({disabled:busy||!!privacyReview||!stagedRecovery?.ready||!active?.ui.isReady()});
 cancelRecovered.update({disabled:busy||!!privacyReview||!stagedRecovery});
 restoreLocal.element.hidden=!!stagedRecovery;saveRecovered.element.hidden=!stagedRecovery;cancelRecovered.element.hidden=!stagedRecovery;
 reviewDiscard.update({disabled:locked||!chosenLocal()||!canReviewLocal()});
 confirmDiscard.update({disabled:locked||!discardPreview||!consentDiscard.checked||!canReviewLocal()});
 consentDiscard.disabled=busy||locked;
 cancelDiscard.update({disabled:busy});
 consultStructures.update({disabled:!canInspectStructure()});
 structurePick.disabled=busy;structureConsent.disabled=busy;
 compareStructure.update({disabled:!canInspectStructure()||!structureEntries[Number(structurePick.value)]});
 discardStructure.update({disabled:!canInspectStructure()||!structurePreview||!structureConsent.checked||structurePreview.comparison.state==="unavailable"});
 closeStructurePanel.update({disabled:busy});
 candidateList.update({disabled:!canInspectStructure()||!!active?.candidateFallback});
 candidatePick.disabled=busy;candidateConsent.disabled=busy;
 candidateRemove.update({disabled:!canInspectStructure()||!candidateConsent.checked||!candidateEntries[Number(candidatePick.value)]});
 candidateRetry.update({disabled:busy||!localEnabled||active?.candidate?.status().state!=="error"});
 candidateRelease.update({disabled:busy||!active?.candidateFallback});
 suspendLocal.update({disabled:busy||!localEnabled||!captureFailed(active)||!!privacyReview||!!revocationEvidence||!!stagedRecovery||!!structuralRecovery||!!review||!active?.ui.isReady()||!!active?.controller.status().saving});
}
function attachLocal(state){
 if(!localEnabled||!localPort||state.local)return;
 const sessionId=crypto.randomUUID();
 // The loopback lab uses a fixed fixture identity, not real authentication.
 const journal=createLocalDraftJournal({port:localPort,uid:"alice-fixture",scope,sessionId,consentEpoch:localEpoch,enabled:true,isAuthorized:(uid,owner)=>localEnabled&&uid==="alice-fixture"&&equal(owner,scope)&&active===state});
 state.journal=journal;state.localSessionId=sessionId;
 try{state.local=createLocalDraftCoordinator({controller:state.controller,journal,sessionId,enabled:true,onChange:status=>localState(state,status)});}
 catch(error){journal.close();state.journal=null;throw error;}
 localState(state,state.local.status());
 const epoch=localEpoch;
 state.candidate=createLocalCandidateWriter({scope,pageId:state.pageId,allocateId:()=>crypto.randomUUID(),openJournal:id=>createLocalDraftJournal({port:localPort,uid:"alice-fixture",scope,sessionId:id,consentEpoch:epoch,enabled:true,isAuthorized:(uid,owner)=>localEnabled&&localEpoch===epoch&&uid==="alice-fixture"&&equal(owner,scope)&&active===state}),onChange:status=>candidateChanged(state,status)});
 candidateChanged(state,state.candidate.status());
}
async function closeLocal(state){
 if(state?.candidateFallback)return false;
 if(!state)return true;
 // The caller has already made the editor inert and paused remote saves.
 // Flush both before detaching either; no await between the two detaches.
 if(state.candidate&&!await state.candidate.flush())return false;
 if(state.local&&!await state.local.flush())return false;
 if(state.candidate&&!state.candidate.canDetach()||state.local&&!state.local.canDetach())return false;
 state.candidate?.detachSettled();state.local?.detachSettled();
 state.candidate=null;state.journal?.close();state.journal=null;state.local=null;return true;
}
function clearLocalEvidence(){draftPanel.hidden=true;clearCandidates();clearStructuralEvidence();evidenceBox.value="";evidenceBox.hidden=true;localMessage.textContent="";localEntries=[];recoveryPick.replaceChildren();recoveryPick.hidden=true;clearLocalPreview();clearDiscardPreview();}
async function toggleLocal(){
 if(busy||revocationEvidence||privacyReview||stagedRecovery||structuralRecovery||!active||active.controller.status().saving||!active.ui.canSuspend())return;
 if(localEnabled){await openPrivacy();return;}
 const state=active;setBusy(true);
 try{
  await openLocalPort();
  const policy=await localLifecycle.inspect();
  const grant=await localLifecycle.activate({expectedEpoch:policy.epoch,confirmed:true});
  localEpoch=grant.epoch;localEnabled=true;
  try{attachLocal(state);}catch(error){localEnabled=false;releaseLocalPort();throw error;}
  localMessage.textContent="Recuperación activada para esta sesión del laboratorio.";
 }catch{if(!localEnabled)releaseLocalPort();localMessage.textContent="No se pudo activar la recuperación local. Conserve o copie su borrador.";}
 finally{setBusy(false);}
}
function renderLocalEntries(state,entries){
  draftPanel.hidden=false;evidenceBox.value=JSON.stringify(entries,null,2);evidenceBox.hidden=!entries.length;
  for(const entry of entries.filter(e=>e.sessionId!==state.localSessionId))for(const draft of entry.evidence.drafts){
   const option=document.createElement("option");option.value=String(localEntries.length);
   option.textContent=new Date(entry.updatedAt).toLocaleString()+" · Bloque "+draft.blockId+(entry.reviewAgeExceeded?" · Revisar antigüedad":"");
   localEntries.push({sessionId:entry.sessionId,versionId:entry.versionId,revision:entry.revision,blockId:draft.blockId});
   recoveryPick.append(option);
  }
  recoveryPick.hidden=!localEntries.length;
  localMessage.textContent=entries.length?"Copias locales encontradas: "+entries.length+". Consulte y copie la evidencia; no se ha aplicado ningún cambio.":"No hay copias locales en esta página.";
}
async function listLocal(){
 if(busy||privacyReview||stagedRecovery||structuralRecovery||!localEnabled||!active?.journal)return;
 const state=active;setBusy(true);clearLocalEvidence();
 try{
  const entries=await state.journal.list(state.pageId);
  if(active!==state)return;
  renderLocalEntries(state,entries);
 }catch{localMessage.textContent="No se pudieron consultar las copias locales. No se modificó la evidencia.";}
 finally{setBusy(false);focusReview(draftPanel);}
}
async function retryLocalCopy(){
 if(busy||privacyReview||!active?.local)return;
 setBusy(true);
 try{if(!await active.local.retry())localMessage.textContent="Copia local no confirmada. Conserve el borrador.";}
 finally{setBusy(false);}
}
const automatic=document.createElement("input");automatic.type="checkbox";automatic.checked=true;automatic.id="persistent-autosave";automatic.setAttribute("aria-label","Guardado automático");
const autoLabel=document.createElement("label");autoLabel.htmlFor=automatic.id;autoLabel.append(automatic," Guardado automático");root.insertBefore(autoLabel,feedback);
const saveStatus=document.createElement("p");saveStatus.className="if-ws-kicker";saveStatus.setAttribute("role","status");saveStatus.setAttribute("aria-label","Estado de guardado");root.insertBefore(saveStatus,host);
function build(initial){
 if(!initial.writable||!["a","b"].includes(initial.page.id))throw Error("Fixture not editable");
 const pageId=initial.page.id,model=createBlockDocument({pageId,scope,initial:initial.blocks.map(canonical)});
 const state={pageId,model,structureRevision:initial.structureRevision,baseline:new Map(initial.blocks.map(b=>[b.id,b])),controller:null,ui:null,stagingFailed:false,local:null,journal:null};
 state.controller=createBlockSaveController({session:{saveBlock:op=>api("/api/save",op),close(){}},scope,pageId,confirmed:initial.blocks,allocateOperationId:()=>crypto.randomUUID(),
  onChange:status=>onSaveState(state,status)});
 state.controller.setAutoSaveEnabled(false);
 state.ui=createTiptapEditorUI({model,allocateId:()=>crypto.randomUUID(),contentOnly:true,onStructure:intent=>void structure(state,intent),onEditorStatus:()=>onEditorChange(state),onCandidate:event=>captureCandidate(state,event)});
 return state;
}
function diff(state){
 const {model,baseline}=state,records=model.snapshot();
 if(records.length!==baseline.size)throw Error("Cambios estructurales no guardables.");
 const changed=[];
 for(const b of records){
  const old=baseline.get(b.id);
  if(!old||["pageId","rank","type","typeVersion","status","schemaVersion"].some(k=>b[k]!==old[k]))throw Error("Cambios estructurales no guardables.");
  if(!equal(b.payload,old.payload))changed.push(b);
 }
 return changed;
}
function dirty(state){if(!state)return false;try{return state.stagingFailed||!!state.controller.status().pending||diff(state).length>0;}catch{return true;}}
function reconcileScheduling(){
 if(!active)return;
 const ready=active.ui.isReady();
 active.controller.setAutoSaveEnabled(automatic.checked&&!busy&&!consentDeferred&&!checkingConsent&&!revocationEvidence&&!privacyReview&&!review&&!stagedRecovery&&!structuralRecovery&&ready&&!active.stagingFailed);
}
function refreshStructureGuard(){if(active)active.ui.setStructureBlocked(dirty(active)||active.controller.status().saving);}
function onSaveState(state,status){
 if(active!==state)return;
 updateBases(state);updateReviewButton();refreshStructureGuard();refreshLocalControls();scheduleDeferredConsent();
 save.update({disabled:busy||!!revocationEvidence||!!privacyReview||!!stagedRecovery||!!structuralRecovery||status.saving});
 if(status.saving){saveStatus.textContent="Guardando…";return;}
 if(status.blocks.some(b=>["conflict","offline","error"].includes(b.state))){
  saveStatus.textContent="Guardado pendiente de revisión.";
  if(!busy)showDraft("Guardado no confirmado. Borrador conservado; copie y compare antes de recargar.");
 }else if(status.pending||state.stagingFailed||diff(state).length)saveStatus.textContent="Cambios pendientes.";
 else if(status.blocks.some(b=>b.state==="confirmed")){saveStatus.textContent="Todos los cambios guardados.";if(!busy){copy.hidden=true;feedback.textContent="Contenido guardado en el emulador.";}}
 else saveStatus.textContent="Sin cambios pendientes.";
}
function onEditorChange(state){
 if(active!==state||busy||revocationEvidence||privacyReview||stagedRecovery||structuralRecovery)return;
 // Pause before staging. During IME or rejected projection, the last
 // accepted content remains pending; do not start a new network request.
 if(!state.ui.isReady()){state.controller.setAutoSaveEnabled(false);refreshStructureGuard();return;}
 try{
  diff(state); // reject structural drift before staging any content
  for(const b of state.model.snapshot()){
   const entry=state.controller.comparison(b.id);
   if(!equal(b.payload,entry.draft??entry.confirmed.payload))state.controller.stage(b.id,b.payload);
  }
  state.stagingFailed=false;
 }catch{state.stagingFailed=true;showDraft("No se pudo preparar el guardado. Borrador conservado.");}
 reconcileScheduling();
 onSaveState(state,state.controller.status());
}
function showDraft(message){feedback.textContent=message;copy.value=JSON.stringify(active.model.snapshot(),null,2);copy.hidden=false;}
function setBusy(value){
 busy=value;const locked=value||!!revocationEvidence||!!privacyReview||!!structuralRecovery||!!stagedRecovery;
 localPanel.setAttribute("aria-busy",String(value));
 save.update({disabled:locked||!!active?.controller.status().saving});selector.disabled=locked;compare.update({disabled:locked});keep.update({disabled:locked});remoteButton.update({disabled:locked});automatic.disabled=locked;if(active)active.ui.element.inert=locked;
 reloadStructure.element.hidden=!structuralRecovery;reloadStructure.update({disabled:value});refreshStructureGuard();reconcileScheduling();refreshLocalControls();scheduleDeferredConsent();
}
const save=createButton({label:"Guardar contenido",variant:"primary",onPress:()=>void saveContent()});
root.insertBefore(save.element,host);
const reloadStructure=createButton({label:"Consultar estructura guardada",onPress:()=>void recoverStructure()});
reloadStructure.element.hidden=true;root.insertBefore(reloadStructure.element,host);
function structuralIntent(intent){
 switch(intent.kind){
  case "insert":return {kind:"insert",newId:"lab-"+crypto.randomUUID(),type:intent.type,beforeId:intent.beforeId??null};
  case "duplicate":return {kind:"duplicate",id:intent.id,newId:"lab-"+crypto.randomUUID()};
  case "split":return {kind:"split",id:intent.id,newId:"lab-"+crypto.randomUUID(),offset:intent.offset};
  case "join":return {kind:"join",id:intent.id,followingId:intent.followingId};
  case "move":return {kind:"move",id:intent.id,beforeId:intent.beforeId??null};
  case "archive":case "restore":return {kind:intent.kind,id:intent.id};
  case "convertSlash":return {kind:"convertSlash",id:intent.id,type:intent.type};
  default:throw Error("Operación incompatible");
 }
}
async function structure(state,intent){
 if(active!==state||busy||revocationEvidence||privacyReview||stagedRecovery||structuralRecovery)return;
 if(consentDeferred||checkingConsent){scheduleDeferredConsent();feedback.textContent="Compruebe el consentimiento local antes de modificar la estructura.";return;}
 if(dirty(state)||state.controller.status().saving){refreshStructureGuard();showDraft("Guarde el contenido antes de modificar los bloques.");return;}
 if(!state.ui.isReady())return;
 const records=[...state.baseline.values()].map(canonical);
 let op,changes;
 try{
  op={operationId:crypto.randomUUID(),pageId:state.pageId,expectedStructureRevision:state.structureRevision,expectedRevisions:records.map(b=>({id:b.id,revision:b.revision})),intent:structuralIntent(intent)};
  changes=planStructuralOperation({op,scope,records,structureRevision:state.structureRevision,hasId:id=>state.baseline.has(id)});
 }catch{feedback.textContent="Operación estructural no disponible.";return;}
 setBusy(true);clearReview();feedback.textContent="Guardando estructura…";let dispatched=false,focusAfter=null,confirmed=false,localReceipt=null,localEvidence=null,cleanupFailed=false;
 try{
  if(localEnabled){
   // Do not start another structural mutation while older evidence awaits
   // review. The persisted epoch still guards every journal transaction.
   if(!state.journal)throw Error("Registro local no disponible.");
   const previous=await state.journal.listStructures(state.pageId);
   if(previous.length){clearLocalEvidence();renderStructuralEntries(previous);feedback.textContent="Revise las operaciones estructurales locales antes de continuar.";return;}
   localEvidence=prepareLocalStructure({op,scope,records,structureRevision:state.structureRevision});
   const epoch=localEpoch;
   const dedicated=createLocalDraftJournal({port:localPort,uid:"alice-fixture",scope,sessionId:op.operationId,consentEpoch:epoch,enabled:true,isAuthorized:(uid,owner)=>localEnabled&&localEpoch===epoch&&uid==="alice-fixture"&&equal(owner,scope)&&active===state});
   try{
    localReceipt=await dedicated.saveStructure(localEvidence);
    if(localReceipt.pageId!==op.pageId||localReceipt.sessionId!==op.operationId||localReceipt.revision!==1||typeof localReceipt.versionId!=="string")throw Error("Registro previo no confirmado.");
   }finally{dedicated.close();}
  }
  dispatched=true;
  const ack=await api("/api/structure",op);
  const expected=new Map(records.map(b=>[b.id,b]));
  for(const change of changes)expected.set(change.after.id,change.after);
  const revision=state.structureRevision+(changes.length?1:0);
  if(ack.status!=="confirmed"||ack.structureRevision!==revision||!Array.isArray(ack.blocks)||ack.blocks.length!==changes.length||
   new Set(ack.blocks.map(b=>b.id)).size!==changes.length||ack.blocks.some(b=>b.lastOperationId!==op.operationId||!changes.some(c=>equal(c.after,canonical(b)))))throw Error("Confirmación no verificable");
  const page=await api("/api/page/"+state.pageId);
  if(!page.writable||page.page.id!==state.pageId||page.structureRevision!==revision||page.blocks.length!==expected.size||new Set(page.blocks.map(b=>b.id)).size!==expected.size||page.blocks.some(b=>!equal(expected.get(b.id),canonical(b))))throw Error("Estructura posterior distinta");
  if(changes.length){
   const next=build(page);await mount(next);
   const target=structuralFocusTarget(records,next.model.active(),op.intent);
   if(target)focusAfter={state:next,...target};
  }
  confirmed=true;
  if(localReceipt){
   // A verified remote ack and read-back are necessary for automatic cleanup.
   // Failure to remove the local entry is not a failed remote transaction.
   try{if(await active.journal.removeStructure({pageId:op.pageId,sourceSessionId:localReceipt.sessionId,expectedRevision:localReceipt.revision,expectedVersionId:localReceipt.versionId,reason:"confirmedByCaller"})!==true)throw Error("Retiro no confirmado.");}
   catch{cleanupFailed=true;}
  }
 }catch(error){
  if(dispatched){
   structuralRecovery={op,pageId:state.pageId};
   copy.value=JSON.stringify({operation:op,blocks:state.model.snapshot(),...(localEvidence?{localEvidence}: {})},null,2);copy.hidden=false;
   feedback.textContent="Estructura no confirmada. Consulte la versión guardada antes de continuar.";
  }else{
   feedback.textContent="No se confirmó el registro estructural local. No se envió la operación.";
  }
 }finally{
  setBusy(false);
  // Focus only after the editor becomes interactive again. WebKit can
  // ignore a focus request while the replacement surface is inert.
  let focusRestored=true;
  if(focusAfter&&!structuralRecovery&&active===focusAfter.state){
   try{focusRestored=active.ui.focusBlock(focusAfter.id,focusAfter.offset);}catch{focusRestored=false;}
  }
  // A failed focus is not a failed transaction; report the distinction.
  if(confirmed&&cleanupFailed)localMessage.textContent="Estructura confirmada; la evidencia local requiere revisión.";
  if(confirmed)feedback.textContent=focusRestored?"Estructura guardada en el emulador.":"Estructura guardada en el emulador. No se pudo recuperar el foco; seleccione un bloque.";
 }
}
async function recoverStructure(){
 if(!structuralRecovery||busy||!active||dirty(active))return;
 const pending=structuralRecovery;setBusy(true);
 try{
  const page=await api("/api/page/"+pending.pageId);
  if(page.page.id!==pending.pageId||!page.writable)throw Error("Página no disponible");
  const next=build(page);await mount(next);structuralRecovery=null;
  feedback.textContent="Estructura guardada consultada. Revise los bloques antes de continuar.";
 }catch{feedback.textContent="No se pudo consultar la estructura. Se conserva la solicitud.";}
 finally{setBusy(false);}
}
const panel=document.createElement("section");panel.hidden=true;panel.className="if-ws-editor-recovery if-ws-persistent-review";panel.setAttribute("aria-label","Comparación de conflicto");
const title=document.createElement("h2");title.textContent="Comparar versiones";
const note=document.createElement("p");note.setAttribute("role","status");
const versions=document.createElement("div");versions.className="if-ws-persistent-versions";
function version(label){
 const box=document.createElement("section"),h=document.createElement("h3"),text=document.createElement("pre"),details=document.createElement("details"),summary=document.createElement("summary"),exact=document.createElement("pre");
 h.textContent=label;text.setAttribute("aria-label",label);summary.textContent="Ver contenido y formato exactos";details.append(summary,exact);box.append(h,text,details);versions.append(box);
 return {text,exact};
}
const localVersion=version("Mi borrador"),remoteVersion=version("Versión guardada");
const compare=createButton({label:"Comparar versiones",onPress:()=>void compareConflict()});
const keep=createButton({label:"Guardar mi borrador",variant:"primary",onPress:()=>void resolve("keepDraft")});
const remoteButton=createButton({label:"Usar versión guardada",onPress:()=>void resolve("useRemote")});
const cancel=createButton({label:"Seguir revisando después",onPress:()=>clearReview()});
const actions=document.createElement("div");actions.className="if-ws-editor-tools";actions.append(keep.element,remoteButton.element,cancel.element);
panel.append(title,note,versions,actions);root.insertBefore(compare.element,host);root.insertBefore(panel,host);compare.element.hidden=true;
function clearReview(){review=null;panel.hidden=true;localVersion.text.textContent=localVersion.exact.textContent=remoteVersion.text.textContent=remoteVersion.exact.textContent="";reconcileScheduling();}
function conflicts(){return active?.controller.status().blocks.filter(b=>b.state==="conflict")??[];}
function updateReviewButton(){compare.element.hidden=conflicts().length===0;}
function updateBases(state){
 for(const [id,old] of state.baseline){
  const record=state.controller.comparison(id).confirmed;
  state.baseline.set(id,{...old,payload:record.payload,revision:record.revision});
 }
}
function present(v,payload){v.text.textContent=Array.isArray(payload.content)?payload.content.map(s=>s.text).join(""):JSON.stringify(payload,null,2);v.exact.textContent=JSON.stringify(payload,null,2);}
function capture(state,page,id){
 const current=state.controller.comparison(id),draft=state.model.get(id),remote=page.blocks.find(b=>b.id===id);
 if(!page.writable||page.page.id!==state.pageId||current.state!=="conflict"||!draft||!remote||
  remote.revision<=current.confirmed.revision||["pageId","type","typeVersion","status"].some(k=>remote[k]!==draft[k])||remote.status!=="active")
  throw Error("No se puede comparar esta versión; conserve el borrador.");
 return {state,id,local:draft.payload,remote,structureRevision:page.structureRevision};
}
function presentReview(next,message="Compare el contenido antes de elegir. Guardar su borrador requiere una nueva escritura."){
 review=next;reconcileScheduling();present(localVersion,next.local);present(remoteVersion,next.remote.payload);note.textContent=message+" Revisión guardada: "+next.remote.revision+".";panel.hidden=false;
}
async function compareConflict(){
 if(busy||revocationEvidence||privacyReview||stagedRecovery||structuralRecovery||!active||active.controller.status().saving||!active.ui.canSuspend())return;
 const state=active,id=conflicts()[0]?.id;if(!id)return;
 setBusy(true);
 try{presentReview(capture(state,await api("/api/page/"+state.pageId),id));}
 catch{clearReview();showDraft("No se pudo comparar; el borrador permanece disponible.");}
 finally{setBusy(false);}
}
async function resolve(choice){
 if(busy||revocationEvidence||privacyReview||stagedRecovery||structuralRecovery||!review||review.state!==active||active.controller.status().saving||!active.ui.canSuspend())return;
 const previous=review,state=active;setBusy(true);
 try{
  const next=capture(state,await api("/api/page/"+state.pageId),previous.id);
  if(!equal(next.local,previous.local)||!equal(next.remote,previous.remote)||next.structureRevision!==previous.structureRevision){
   presentReview(next,"Las versiones cambiaron. Revise nuevamente antes de confirmar.");return;
  }
  // Preserve the exact candidate that was compared, including later typing.
  state.controller.stage(next.id,next.local);
  if(!state.controller.resolveConflict(next.id,{remote:next.remote,choice}))throw Error("Comparación no disponible");
  if(choice==="useRemote"){
   state.model.update(next.id,next.remote.payload);
   if(!state.ui.resync())throw Error("Vista no sincronizada");
  }else if(state.controller.comparison(next.id).state==="reviewed"){
   // A distinct, explicitly requested CAS; never reuse the failed operation.
   if(!await state.controller.applyReviewed(next.id)){
    updateBases(state);clearReview();showDraft("Guardado no confirmado. Borrador conservado; copie y compare antes de recargar.");return;
   }
  }
  updateBases(state);clearReview();updateReviewButton();
  if(dirty(state))showDraft("Conflicto resuelto. Todavía hay cambios pendientes.");
  else {copy.hidden=true;feedback.textContent=choice==="useRemote"?"Versión guardada recuperada.":"Borrador guardado tras revisión.";}
 }catch{clearReview();showDraft("No se pudo resolver el conflicto. Borrador conservado.");}
 finally{updateReviewButton();setBusy(false);}
}
async function mount(next){
 // Flush local evidence before replacing the active controller. Keep the
 // old editor if storage fails; no speculative remote or local recovery.
 const previous=active;
 if(previous?.candidateFallback||previous?.candidate&&!await previous.candidate.flush()||previous?.local&&!await previous.local.flush()){
  next.ui.destroy();next.controller.close();throw Error("Copia local pendiente.");
 }
 next.ui.element.inert=busy||!!structuralRecovery;next.ui.element.hidden=true;
 host.append(next.ui.element);
 try{
  if(!next.ui.mount())throw Error("Editor no disponible.");
  if(previous&&!await closeLocal(previous))throw Error("Copia local pendiente.");
 }catch(e){next.ui.destroy();next.controller.close();throw e;}
 if(previous){previous.ui.destroy();previous.controller.close();}
 active=next;next.ui.element.hidden=false;selector.value=next.pageId;copy.hidden=true;clearLocalEvidence();
 if(localEnabled){
  try{attachLocal(next);}catch{localEnabled=false;releaseLocalPort();localStatus.textContent="Recuperación local no disponible. Copias anteriores conservadas.";}
 }
 clearReview();updateReviewButton();onSaveState(next,next.controller.status());
}
async function saveContent(){
 if(busy||revocationEvidence||privacyReview||stagedRecovery||structuralRecovery||!active||active.controller.status().saving||!active.ui.canSuspend())return;
 const state=active;setBusy(true);clearReview();
 try{
  diff(state);
  for(const b of state.model.snapshot()){
   const entry=state.controller.comparison(b.id);
   if(!equal(b.payload,entry.draft??entry.confirmed.payload))state.controller.stage(b.id,b.payload);
  }
  state.stagingFailed=false;
  const confirmed=await state.controller.flushAll();
  // Even if another block failed, keep each independently confirmed base.
  updateBases(state);updateReviewButton();
  if(!confirmed){showDraft("Guardado no confirmado. Borrador conservado; copie y compare antes de recargar.");return;}
  copy.hidden=true;feedback.textContent="Contenido guardado en el emulador.";
 }catch(e){showDraft("No se pudo guardar. Borrador conservado.");}
 finally{updateReviewButton();setBusy(false);}
}
async function navigate(pageId){
 if(!active||busy||revocationEvidence||privacyReview||stagedRecovery||structuralRecovery||pageId===active.pageId)return;
 selector.value=active.pageId;
 if(consentDeferred||checkingConsent){scheduleDeferredConsent();feedback.textContent="Compruebe el consentimiento local antes de cambiar de página.";return;}
 if(!active.ui.canSuspend()||dirty(active)){showDraft("Guarde o recupere el borrador antes de cambiar de página.");return;}
 setBusy(true);
 try{
  const initial=await api("/api/page/"+pageId);
  if(initial.page.id!==pageId)throw Error("Página inesperada.");
  // Guard again before replacing the clean editor.
  if(dirty(active)||!active.ui.canSuspend())throw Error("Borrador pendiente.");
  const next=build(initial);await mount(next);feedback.textContent="Página abierta.";
 }catch(e){feedback.textContent="No se pudo abrir la página; se conserva el editor actual.";}
 finally{setBusy(false);}
}
automatic.addEventListener("change",()=>{if(active)onEditorChange(active);});
selector.addEventListener("change",()=>void navigate(selector.value));
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden"){if(active?.local)void active.local.flush();if(active?.candidate)void active.candidate.flush();}else if(document.visibilityState==="visible")void checkLocalConsent();});
window.addEventListener("focus",()=>void checkLocalConsent());
window.addEventListener("beforeunload",e=>{if(busy||revocationEvidence||structuralRecovery||active?.candidateFallback||["pending","error"].includes(active?.candidate?.status().state)||dirty(active)||active?.local?.status().state==="pending"||active?.local?.status().state==="error"||active&&!active.ui.canSuspend()){e.preventDefault();e.returnValue="";}});
document.getElementById("theme").addEventListener("change",e=>root.dataset.profileShell=e.target.value);
document.getElementById("light").addEventListener("change",e=>root.dataset.theme=e.target.value);
setBusy(true);
try{await mount(build(await api("/api/page/a")));}catch{feedback.textContent="No se pudo abrir el documento de prueba.";}finally{setBusy(!active);}
