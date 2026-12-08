import {createElement as el} from "../../shared/dom/elements.js";
import {createButton} from "../../shared/ui/button.js";
import {createScopeLifecycle} from "../../shared/lifecycle/scope.js";
import {createReadingExportView} from "./reading-export-view.js";
import {decodeProjectArchive} from "../application/project-archive.js";
import {exportWorkspaceMarkdown} from "../application/workspace-markdown.js";
import {encodeWorkspaceBackup,BACKUP_MAX_BYTES} from "../application/workspace-backup.js";
import {prepareSyntheticProjectRestore} from "../application/project-restore.js";
import {clearRetiredReadingContent as scrub} from "./reading-private-dom.js";

export function createProjectWritingView({capture,bibliography,documents,actor,allocateId,allocateProjectId,durableSession=null},doc=globalThis.document){
 if(durableSession&&(actor?.uid!==durableSession.ownerUid||durableSession.signal?.aborted!==false))throw Error("Sesión de respaldo incompatible.");
 const life=createScopeLifecycle(),stage=createScopeLifecycle(),E=(tag,props)=>el(tag,props,doc);
 const heading=E("h3",{text:"Escritura y respaldo",attrs:{tabindex:-1}});
 const feedback=E("p",{attrs:{role:"status","aria-live":"polite"}});
 const body=E("div",{className:"if-ws-reading-export-items"});
 const tabs=E("div",{className:"if-ws-reading-actions"});
 const element=E("section",{className:"if-ws-reading-export if-ws-project-writing",attrs:{"aria-label":"Escritura y respaldo"},children:[heading,E("p",{text:(durableSession?"Laboratorio aislado · persistencia de emulador. ":"Laboratorio local · datos ficticios. ")+"No se modifica el proyecto original. Las copias JSON contienen contenido privado y no están cifradas."}),tabs,feedback,body]});
 let closed=false,saved=null,plan=null,restored=null,preview=null,bib=null,urls=new Map(),pending=false;
 function button(label,onPress,owner=stage,variant="secondary"){
  const b=createButton({label,onPress,variant},doc);owner.addCleanup(()=>b.destroy());return b;
 }
 function retire(){
  if(preview)preview.value="";preview=null;
  for(const url of urls.values())try{doc.defaultView.URL.revokeObjectURL(url);}catch{}urls.clear();
  plan?.cancel();plan=null;restored?.close();restored=null;bib?.destroy();bib=null;
  for(const child of Array.from(body.children))scrub(child);
  stage.reset();body.replaceChildren();feedback.textContent="";pending=false;
 }
 function download(path,content,mediaType){
  const win=doc.defaultView;
  try{
   if(!/^(?:[a-z0-9-]+)\.(?:md|json)$/.test(path))throw Error("Nombre incompatible");
   let url=urls.get(path);if(!url){url=win.URL.createObjectURL(new win.Blob([content],{type:mediaType+";charset=utf-8"}));urls.set(path,url);}
   const a=doc.createElement("a");a.href=url;a.download=path;a.hidden=true;doc.body.append(a);try{a.click();}finally{a.remove();}
  }catch{feedback.textContent="No se pudo iniciar la descarga.";}
 }
 function fileList(files){
  const select=E("select",{className:"if-ui-input",attrs:{"aria-label":"Archivo de escrito"},children:files.map((f,i)=>E("option",{text:f.path,attrs:{value:String(i)}}))});
  preview=E("textarea",{className:"if-ui-input",attrs:{readonly:true,rows:10,"aria-label":"Vista previa del escrito"}});
  const change=()=>{preview.value=files[Number(select.value)].content;};
  stage.listen(select,"change",change);change();
  body.append(select,preview,button("Descargar archivo de escrito",()=>{const f=files[Number(select.value)];download(f.path,f.content,"text/markdown");}).element);
 }
 function prepare(){
  if(pending)return;
  if(durableSession){
   const token=stage.capture();pending=true;
   void (async()=>{try{const fresh=await durableSession.capture();if(!stage.isCurrent(token))return;
    decodeProjectArchive(fresh.text);saved=fresh.text;showExport();feedback.textContent="Copia confirmada del emulador preparada.";
   }catch{if(stage.isCurrent(token))feedback.textContent="No se pudo preparar la copia confirmada.";}
   finally{if(stage.isCurrent(token))pending=false;}})();return;
  }
  try{const fresh=capture();decodeProjectArchive(fresh.text);saved=fresh.text;showExport();feedback.textContent="Copia local preparada.";}
  catch{feedback.textContent="No se pudo preparar el archivo. Revise el estado del editor y los registros."; }
 }
 function showExport(){
  retire();
  body.append(E("p",{text:(durableSession?"El archivo contiene únicamente datos confirmados del emulador. No incluye borradores locales ni operaciones inciertas. ":"El archivo es una instantánea explícita del estado confirmado del modelo local. ")+"La vista Markdown no es restaurable; conserva la cita y sus datos de edición."}),button("Preparar copia del proyecto",prepare,stage,"primary").element);
  if(!saved)return;
  const checked=decodeProjectArchive(saved),summary=checked.summary;
  body.append(E("p",{text:summary.pages+" páginas · "+summary.blocks+" bloques · "+summary.notes+" notas · "+summary.concepts+" registros conceptuales · "+summary.arguments+" formulaciones"+(summary.tasks===undefined?"":" · "+summary.tasks+" tareas · "+summary.journalEntries+" entradas de bitácora")}),button("Descargar respaldo JSON",()=>download("investigacion-project.json",saved,"application/json")).element);
  const md=exportWorkspaceMarkdown(JSON.stringify(checked.data.workspace));fileList(md.files);
  body.append(E("p",{text:"Advertencias de Markdown: "+(md.report.warnings.join(" · ")||"ninguna")+". Los checkpoints y borradores pendientes no forman parte del escrito confirmado."}));
 }
 function showBibliography(){
  retire();bib=createReadingExportView({bibliography,documents,groupIdenticalEditions:true},doc);body.append(bib.element);bib.focus();
 }
 function inspect(text){
  if(closed)return;
  if(durableSession){showDurableTitle(text);return;}
  retire();
  try{
   const targetScope={scopeKind:"project",projectId:allocateProjectId()};
   plan=prepareSyntheticProjectRestore({text,actor,targetScope,allocateId});
   const r=plan.report;
   body.append(E("h4",{text:"Revisión de restauración"}),E("p",{text:"Destino local nuevo: "+r.scope.projectId}),E("p",{text:r.workspace.pages+" páginas · "+r.workspace.blocks+" bloques · "+plan.idMap.length+" identidades remapeadas"}),E("p",{text:(r.unavailableReferences.length+(r.workspace.unavailable??[]).filter(x=>x.unavailableNoteRevisions.length).length)+" referencias o revisiones ausentes; no se fabricarán fuentes."}));
   const missing=[...r.unavailableReferences.map(x=>x.from.kind+" · "+x.from.id),...(r.workspace.unavailable??[]).filter(x=>x.unavailableNoteRevisions.length).map(x=>x.from.kind+" · "+x.from.id+" · revisiones: "+x.unavailableNoteRevisions.join(", "))];
   if(missing.length){body.append(E("h4",{text:"Referencias no disponibles"}),E("ul",{children:missing.map(s=>E("li",{text:s}))}));}
   const confirm=button("Restaurar en proyecto nuevo",()=>{
    try{const result=plan.confirm({confirmed:true});plan=null;retire();restored=result;const c=result.session.readBackup();body.append(E("h4",{text:"Proyecto restaurado localmente"}),E("p",{text:c.pages.length+" páginas recuperadas · "+result.graph.exportState().noteLinks.length+" conexiones de notas · "+result.recovery.drafts.length+" borradores para revisión manual · "+result.organization.exportState().tasks.length+" tareas · "+result.organization.exportState().journal.length+" entradas de bitácora"}));
     const md=exportWorkspaceMarkdown(encodeWorkspaceBackup({scope:result.scope,confirmed:c}));fileList(md.files);feedback.textContent="Restauración local completada. El proyecto original permanece intacto.";
    }catch{feedback.textContent="No se pudo confirmar el plan local."; }
   },stage,"primary");
   confirm.update({disabled:!r.ready});body.append(confirm.element,button("Cancelar restauración",showImport).element);
   if(!r.ready)feedback.textContent="El plan contiene referencias internas no resueltas; no se puede confirmar.";
  }catch{showImport();feedback.textContent="Archivo incompatible o restauración no disponible. Se conserva el original.";}
 }
 function showDurableTitle(text){
  retire();const title=doc.createElement("input");title.type="text";title.className="if-ui-input";title.maxLength=240;title.setAttribute("aria-label","Título del proyecto restaurado");
  body.append(E("p",{text:"Se creará un proyecto nuevo y pausado en el emulador. Revise el contenido antes de confirmar."}),title,
   button("Revisar restauración persistente",()=>{try{durableSession.prepare(text,title.value.trim());showDurableReview();}
    catch{feedback.textContent="No se pudo preparar el destino; revise el título y el archivo.";}} ,stage,"primary").element,
   button("Cancelar",showImport).element);
 }
 function showDurableReview(){
  retire();
  const r=durableSession.review;
  if(!r){showImport();return;}
  body.append(E("h4",{text:"Revisión de restauración persistente"}),E("p",{text:r.title+" · destino nuevo: "+r.scope.projectId}),
   E("p",{text:r.summary.pages+" páginas · "+r.summary.blocks+" bloques · "+r.summary.notes+" notas · "+r.unavailableCount+" referencias ausentes · "+r.unavailableNoteRevisionCount+" revisiones de notas no disponibles · "+r.provenanceUnavailableCount+" checkpoints sin procedencia operativa"}));
  body.append(E("p",{text:"Estimación de laboratorio: "+r.estimatedWriteCount+" documentos nuevos. La comprobación definitiva se realiza al confirmar."}));
  const uncertain=durableSession.state==="uncertain";
  if(uncertain)body.append(E("p",{text:"Confirmación incierta. Concilie la misma solicitud; no cree otro destino."}));
  const confirm=button(uncertain?"Conciliar misma restauración":"Confirmar restauración persistente",async()=>{
   if(pending)return;const token=stage.capture();pending=true;confirm.update({disabled:true});cancel.update({disabled:true});
   try{const result=await durableSession.confirm({confirmed:true});if(!stage.isCurrent(token))return;
    retire();body.append(E("h4",{text:"Proyecto restaurado en el emulador"}),E("p",{text:"Destino pausado: "+result.scope.projectId+". Contenido confirmado mediante relectura."}));feedback.textContent="Restauración confirmada.";
   }catch{if(stage.isCurrent(token)){showDurableReview();feedback.textContent=durableSession.state==="uncertain"?"Confirmación incierta; conserve esta solicitud.":"No se pudo confirmar el destino.";}
   }finally{if(stage.isCurrent(token))pending=false;}
  },stage,"primary");
  const cancel=button("Cancelar restauración",()=>{if(durableSession.cancel())showImport();});
  confirm.update({disabled:durableSession.state==="restoring"});cancel.update({disabled:uncertain||durableSession.state==="restoring"});
  body.append(confirm.element,cancel.element);
 }
 function showDurableRecovery(){
  retire();
  body.append(E("h4",{text:"Restauración pendiente de comprobar"}),E("p",{text:"La sesión anterior se cerró sin confirmación. Solo se conserva la identidad de destino en memoria; no se volverá a enviar el archivo."}));
  const check=button("Consultar confirmación anterior",async()=>{
   if(pending)return;const token=stage.capture();pending=true;check.update({disabled:true});
   try{
    const result=await durableSession.reconcile();if(!stage.isCurrent(token))return;
    if(result.status==="commitObserved"||result.status==="resolvedElsewhere"){
     showImport();feedback.textContent=result.status==="commitObserved"?"Se encontró la marca de confirmación del destino. Revise el proyecto antes de usarlo; no se comparó todo su contenido.":"La solicitud ya fue conciliada.";
    }else feedback.textContent="No hay confirmación verificable. No se creará otra copia.";
   }catch{if(stage.isCurrent(token))feedback.textContent="No se pudo comprobar la restauración anterior.";}
   finally{if(stage.isCurrent(token)){pending=false;check.update({disabled:false});}}
  },stage,"primary");body.append(check.element);
 }
 function showImport(){
  retire();
  if(durableSession&&["recovery","reconciling"].includes(durableSession.state)){showDurableRecovery();return;}
  if(durableSession&&["review","restoring","uncertain"].includes(durableSession.state)){showDurableReview();return;}
  // The restricted shared factory intentionally excludes file inputs.
  const file=doc.createElement("input");file.type="file";file.accept=".json,application/json";file.setAttribute("aria-label","Archivo JSON de investigación");
  stage.listen(file,"change",async()=>{
   const chosen=file.files?.[0];if(!chosen)return;
   if(chosen.size>BACKUP_MAX_BYTES){feedback.textContent="El archivo supera 20 MiB.";file.value="";return;}
   const token=stage.capture();pending=true;file.disabled=true;
   try{const text=await chosen.text();if(stage.isCurrent(token))inspect(text);}
   catch{if(stage.isCurrent(token))feedback.textContent="No se pudo leer el archivo.";}
   finally{if(stage.isCurrent(token)){pending=false;file.value="";file.disabled=false;}}
  });
  body.append(E("p",{text:durableSession?"Seleccione un JSON local para revisar y confirmar una copia persistente en el emulador aislado.":"Seleccione un JSON local. No se envía a un servidor. La restauración abre una copia sintética de inspección, no otro editor."}),file);
  if(saved)body.append(button("Revisar copia recién preparada",()=>{if(!pending)inspect(saved);}).element);
 }
 const navigate=fn=>()=>{if(durableSession&&["restoring","capturing","reconciling"].includes(durableSession.state))return;fn();};
 tabs.append(button("Escrito y archivo JSON",navigate(showExport),life).element,button("Referencias bibliográficas",navigate(showBibliography),life).element,button("Importar investigación",navigate(showImport),life).element);
 function destroy(){
  if(closed)return;closed=true;element.hidden=true;saved=null;
  try{retire();}finally{
   try{durableSession?.close();}finally{
    try{scrub(element);}finally{
     try{stage.dispose();}finally{
      try{life.dispose();}finally{element.replaceChildren();element.remove();}
     }
    }
   }
  }
 }
 if(durableSession)life.listen(durableSession.signal,"abort",destroy);
 if(durableSession?.state==="recovery")showDurableRecovery();else showExport();
 return Object.freeze({element,focus(){if(!closed)heading.focus();},destroy});
}
