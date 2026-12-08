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
 const feedback=E("p",{attrs:{role:"status","aria-live":"polite","aria-atomic":true}});
 const body=E("div",{className:"if-ws-reading-export-items",attrs:{"aria-busy":false}});
 const tabs=E("div",{className:"if-ws-reading-actions",attrs:{role:"group","aria-label":"Secciones de escritura y respaldo"}});
 const element=E("section",{className:"if-ws-reading-export if-ws-project-writing",attrs:{"aria-label":"Escritura y respaldo"},children:[heading,E("p",{text:(durableSession?"Laboratorio aislado · persistencia de emulador. ":"Laboratorio local · datos ficticios. ")+"No se modifica el proyecto original. Las copias JSON contienen contenido privado y no están cifradas."}),tabs,feedback,body]});
 let closed=false,saved=null,plan=null,restored=null,preview=null,bib=null,urls=new Map(),pending=false,stageTitle=null;
 const sections=new Map();
 function section(name){for(const [key,b] of sections)b.element.setAttribute("aria-pressed",String(key===name));}
 function setPending(value){
  pending=value;body.setAttribute("aria-busy",String(value));
  for(const b of sections.values())b.update({disabled:value});
 }
 function addTitle(text){stageTitle=E("h4",{text,attrs:{tabindex:-1}});body.append(stageTitle);}
 function focusStage(){if(!closed&&stageTitle?.isConnected)stageTitle.focus();}
 function ownsFocus(){return element.contains(doc.activeElement)||doc.activeElement===doc.body;}
 function button(label,onPress,owner=stage,variant="secondary"){
  const b=createButton({label,onPress,variant},doc);owner.addCleanup(()=>b.destroy());return b;
 }
 function retire(){
  if(preview)preview.value="";preview=null;
  for(const url of urls.values())try{doc.defaultView.URL.revokeObjectURL(url);}catch{}urls.clear();
  plan?.cancel();plan=null;restored?.close();restored=null;bib?.destroy();bib=null;
  for(const child of Array.from(body.children))scrub(child);
  stage.reset();body.replaceChildren();stageTitle=null;feedback.textContent="";setPending(false);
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
   const token=stage.capture();setPending(true);feedback.textContent="Preparando copia confirmada.";
   void (async()=>{try{const fresh=await durableSession.capture();if(!stage.isCurrent(token))return;
    decodeProjectArchive(fresh.text);saved=fresh.text;showExport(ownsFocus());feedback.textContent="Copia confirmada del emulador preparada.";
   }catch{if(stage.isCurrent(token))feedback.textContent="No se pudo preparar la copia confirmada.";}
   finally{if(stage.isCurrent(token))setPending(false);}})();return;
  }
  try{const fresh=capture();decodeProjectArchive(fresh.text);saved=fresh.text;showExport(true);feedback.textContent="Copia local preparada.";}
  catch{feedback.textContent="No se pudo preparar el archivo. Revise el estado del editor y los registros."; }
 }
 function showExport(moveFocus=false){
  retire();section("export");addTitle(saved?"Copia preparada":"Preparar escrito y archivo JSON");
  body.append(E("p",{text:(durableSession?"El archivo contiene únicamente datos confirmados del emulador. No incluye borradores locales ni operaciones inciertas. ":"El archivo es una instantánea explícita del estado confirmado del modelo local. ")+"La vista Markdown no es restaurable; conserva la cita y sus datos de edición."}),button("Preparar copia del proyecto",prepare,stage,"primary").element);
  if(!saved){if(moveFocus)focusStage();return;}
  const checked=decodeProjectArchive(saved),summary=checked.summary;
  body.append(E("p",{text:summary.pages+" páginas · "+summary.blocks+" bloques · "+summary.notes+" notas · "+summary.concepts+" registros conceptuales · "+summary.arguments+" formulaciones"+(summary.tasks===undefined?"":" · "+summary.tasks+" tareas · "+summary.journalEntries+" entradas de bitácora")}),button("Descargar respaldo JSON",()=>download("investigacion-project.json",saved,"application/json")).element);
  const md=exportWorkspaceMarkdown(JSON.stringify(checked.data.workspace));fileList(md.files);
  body.append(E("p",{text:"Advertencias de Markdown: "+(md.report.warnings.join(" · ")||"ninguna")+". Los checkpoints y borradores pendientes no forman parte del escrito confirmado."}));
  if(moveFocus)focusStage();
 }
 function showBibliography(){
  retire();section("bibliography");bib=createReadingExportView({bibliography,documents,groupIdenticalEditions:true},doc);body.append(bib.element);bib.focus();
 }
 function inspect(text){
  if(closed)return;
  if(durableSession){showDurableTitle(text);return;}
  retire();
  try{
   const targetScope={scopeKind:"project",projectId:allocateProjectId()};
   plan=prepareSyntheticProjectRestore({text,actor,targetScope,allocateId});
   const r=plan.report;
   section("import");addTitle("Revisión de restauración");body.append(E("p",{text:"Destino local nuevo: "+r.scope.projectId}),E("p",{text:r.workspace.pages+" páginas · "+r.workspace.blocks+" bloques · "+plan.idMap.length+" identidades remapeadas"}),E("p",{text:(r.unavailableReferences.length+(r.workspace.unavailable??[]).filter(x=>x.unavailableNoteRevisions.length).length)+" referencias o revisiones ausentes; no se fabricarán fuentes."}));
   const missing=[...r.unavailableReferences.map(x=>x.from.kind+" · "+x.from.id),...(r.workspace.unavailable??[]).filter(x=>x.unavailableNoteRevisions.length).map(x=>x.from.kind+" · "+x.from.id+" · revisiones: "+x.unavailableNoteRevisions.join(", "))];
   if(missing.length){body.append(E("h4",{text:"Referencias no disponibles"}),E("ul",{children:missing.map(s=>E("li",{text:s}))}));}
   const confirm=button("Restaurar en proyecto nuevo",()=>{
    try{const result=plan.confirm({confirmed:true});plan=null;retire();restored=result;const c=result.session.readBackup();addTitle("Proyecto restaurado localmente");body.append(E("p",{text:c.pages.length+" páginas recuperadas · "+result.graph.exportState().noteLinks.length+" conexiones de notas · "+result.recovery.drafts.length+" borradores para revisión manual · "+result.organization.exportState().tasks.length+" tareas · "+result.organization.exportState().journal.length+" entradas de bitácora"}));
     const md=exportWorkspaceMarkdown(encodeWorkspaceBackup({scope:result.scope,confirmed:c}));fileList(md.files);focusStage();feedback.textContent="Restauración local completada. El proyecto original permanece intacto.";
    }catch{feedback.textContent="No se pudo confirmar el plan local."; }
   },stage,"primary");
   confirm.update({disabled:!r.ready});body.append(confirm.element,button("Cancelar restauración",()=>showImport(true)).element);focusStage();
   if(!r.ready)feedback.textContent="El plan contiene referencias internas no resueltas; no se puede confirmar.";
  }catch{showImport(true);feedback.textContent="Archivo incompatible o restauración no disponible. Se conserva el original.";}
 }
 function showDurableTitle(text){
  retire();section("import");addTitle("Destino de la restauración");const title=doc.createElement("input");title.type="text";title.className="if-ui-input";title.maxLength=240;title.required=true;title.setAttribute("aria-label","Título del proyecto restaurado");
  body.append(E("p",{text:"Se creará un proyecto nuevo y pausado en el emulador. Revise el contenido antes de confirmar."}),title,
   button("Revisar restauración persistente",()=>{try{durableSession.prepare(text,title.value.trim());showDurableReview(true);}
    catch{feedback.textContent="No se pudo preparar el destino; revise el título y el archivo.";}} ,stage,"primary").element,
   button("Cancelar",()=>showImport(true)).element);focusStage();
 }
 function showDurableReview(moveFocus=false){
  retire();section("import");
  const r=durableSession.review;
  if(!r){showImport(moveFocus);return;}
  addTitle("Revisión de restauración persistente");body.append(E("p",{text:r.title+" · destino nuevo: "+r.scope.projectId}),
   E("p",{text:r.summary.pages+" páginas · "+r.summary.blocks+" bloques · "+r.summary.notes+" notas · "+r.unavailableCount+" referencias ausentes · "+r.unavailableNoteRevisionCount+" revisiones de notas no disponibles · "+r.provenanceUnavailableCount+" checkpoints sin procedencia operativa"}));
  body.append(E("p",{text:"Estimación de laboratorio: "+r.estimatedWriteCount+" documentos nuevos. La comprobación definitiva se realiza al confirmar."}));
  const uncertain=durableSession.state==="uncertain";
  if(uncertain)body.append(E("p",{text:"Confirmación incierta. Concilie la misma solicitud; no cree otro destino."}));
  const confirm=button(uncertain?"Conciliar misma restauración":"Confirmar restauración persistente",async()=>{
   if(pending)return;const token=stage.capture();setPending(true);confirm.update({disabled:true});cancel.update({disabled:true});feedback.textContent="Comprobando restauración.";
   try{const result=await durableSession.confirm({confirmed:true});if(!stage.isCurrent(token))return;
    const moveFocus=ownsFocus();retire();addTitle("Proyecto restaurado en el emulador");body.append(E("p",{text:"Destino pausado: "+result.scope.projectId+". Contenido confirmado mediante relectura."}));if(moveFocus)focusStage();feedback.textContent="Restauración confirmada.";
   }catch{if(stage.isCurrent(token)){showDurableReview(ownsFocus());feedback.textContent=durableSession.state==="uncertain"?"Confirmación incierta; conserve esta solicitud.":"No se pudo confirmar el destino.";}
   }finally{if(stage.isCurrent(token))setPending(false);}
  },stage,"primary");
  const cancel=button("Cancelar restauración",()=>{if(durableSession.cancel())showImport(true);});
  confirm.update({disabled:durableSession.state==="restoring"});cancel.update({disabled:uncertain||durableSession.state==="restoring"});
  body.append(confirm.element,cancel.element);if(moveFocus)focusStage();
 }
 function showDurableRecovery(moveFocus=false){
  retire();section("import");addTitle("Restauración pendiente de comprobar");
  body.append(E("p",{text:"La sesión anterior se cerró sin confirmación. Solo se conserva la identidad de destino en memoria; no se volverá a enviar el archivo."}));
  const check=button("Consultar confirmación anterior",async()=>{
   if(pending)return;const token=stage.capture();setPending(true);check.update({disabled:true});feedback.textContent="Consultando confirmación anterior.";
   try{
    const result=await durableSession.reconcile();if(!stage.isCurrent(token))return;
    if(result.status==="commitObserved"||result.status==="resolvedElsewhere"){
     showImport(ownsFocus());feedback.textContent=result.status==="commitObserved"?"Se encontró la marca de confirmación del destino. Revise el proyecto antes de usarlo; no se comparó todo su contenido.":"La solicitud ya fue conciliada.";
    }else feedback.textContent="No hay confirmación verificable. No se creará otra copia.";
   }catch{if(stage.isCurrent(token))feedback.textContent="No se pudo comprobar la restauración anterior.";}
   finally{if(stage.isCurrent(token)){setPending(false);check.update({disabled:false});}}
  },stage,"primary");body.append(check.element);if(moveFocus)focusStage();
 }
 function showImport(moveFocus=false){
  retire();section("import");
  if(durableSession&&["recovery","reconciling"].includes(durableSession.state)){showDurableRecovery(moveFocus);return;}
  if(durableSession&&["review","restoring","uncertain"].includes(durableSession.state)){showDurableReview(moveFocus);return;}
  addTitle("Importar archivo de investigación");
  // The restricted shared factory intentionally excludes file inputs.
  const file=doc.createElement("input");file.type="file";file.accept=".json,application/json";file.setAttribute("aria-label","Archivo JSON de investigación");
  stage.listen(file,"change",async()=>{
   const chosen=file.files?.[0];if(!chosen)return;
   if(chosen.size>BACKUP_MAX_BYTES){feedback.textContent="El archivo supera 20 MiB.";file.value="";return;}
   const token=stage.capture();setPending(true);file.disabled=true;
   try{const text=await chosen.text();if(stage.isCurrent(token))inspect(text);}
   catch{if(stage.isCurrent(token))feedback.textContent="No se pudo leer el archivo.";}
   finally{if(stage.isCurrent(token)){setPending(false);file.value="";file.disabled=false;}}
  });
  body.append(E("p",{text:durableSession?"Seleccione un JSON local para revisar y confirmar una copia persistente en el emulador aislado.":"Seleccione un JSON local. No se envía a un servidor. La restauración abre una copia sintética de inspección, no otro editor."}),file);
  if(saved)body.append(button("Revisar copia recién preparada",()=>{if(!pending)inspect(saved);}).element);
  if(moveFocus)focusStage();
 }
 const navigate=fn=>()=>{if(pending||durableSession&&["restoring","capturing","reconciling"].includes(durableSession.state))return;fn(true);};
 for(const [key,label,fn] of [["export","Escrito y archivo JSON",showExport],["bibliography","Referencias bibliográficas",showBibliography],["import","Importar investigación",showImport]]){
  const b=button(label,navigate(fn),life);sections.set(key,b);tabs.append(b.element);
 }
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
