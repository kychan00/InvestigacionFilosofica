import { subscribeResearchNotes, createResearchNote, updateResearchNote, deleteResearchNote } from "./research-notes-store.js?v=20261128-notebook-v9-audit";
import { createNotesAtlas } from "./research-notes-atlas.js?v=20261128-notebook-v9-audit";
import { createNotesBoard } from "./research-notes-board.js?v=20261128-notebook-v9b-gestures";
import { selectProjectNotes, groupProjectNotes } from "./research-notes-archive.js";
import { formatApa, initialApaAuthors, apaKind } from "./research-citations-apa.js";
import { captureNoteSource, NOTE_TYPES, normalizeNoteInput } from "./research-notes-model.js";
import { notebookFile } from "./research-notes-export.js";
import { auth } from "./firebase-client.js";
import {workBibliographicDefaults,writeBibliographyFields,readBibliographyFields} from "./research-work-bibliography.js";

const labels = {reflection:"Nota personal",idea:"Idea clave",quote:"Cita textual",contradiction:"Contradicción",question:"Pregunta",connection:"Conexión"};
const locLabels = {page:"p.",paragraph:"párr.",section:"sección",other:"localizador"};
function element(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
}
function button(text, action) {
  const el = element("button","",text);
  el.type = "button";
  el.addEventListener("click",action);
  return el;
}
export function createResearchNotebook({dialog, workList, archivePanel, atlasPanel, getBibliography=()=>null, saveBibliography=async()=>{throw new Error("unavailable")}, bibliographyReady=()=>true,bibliographyAvailable=bibliographyReady}) {
  const form = dialog.querySelector("form");
  const archiveList=archivePanel.querySelector("[data-notes-archive-list]");
  const archiveStatus=archivePanel.querySelector("[data-notes-archive-status]");
  const archiveSearch=archivePanel.querySelector("[data-notes-search]");
  const archiveType=archivePanel.querySelector("[data-notes-archive-type]");
  const archiveWork=archivePanel.querySelector("[data-notes-archive-work]");
  const archivePinned=archivePanel.querySelector("[data-notes-archive-pinned]");
  const archiveDetached=archivePanel.querySelector("[data-notes-archive-detached]");
  const exportPanel=archivePanel.querySelector("[data-notes-export]");
  const exportScope=exportPanel.querySelector("select");
  const exportStatus=exportPanel.querySelector("[data-notes-export-status]");
  const exportButtons=[...exportPanel.querySelectorAll("[data-notes-export-format]")];
  const boardPanel=archivePanel.querySelector("[data-notes-board]");
  const viewButtons=[...archivePanel.querySelectorAll("[data-notes-layout]")];
  const board=createNotesBoard({panel:boardPanel,onOpen:(n,trigger)=>{
    const existing=archiveWorks.find(w=>w.id===n.source?.workId);
    open(existing||{...n.source,id:n.source.workId},trigger,!existing,n.id);
  }});
  const atlas=createNotesAtlas({panel:atlasPanel,onOpen:(n,trigger)=>{
    const existing=archiveWorks.find(w=>w.id===n.source?.workId);
    open(existing||{...n.source,id:n.source.workId},trigger,!existing,n.id);
  },onLinks:items=>board.setLinks(items)});
  let archiveLayout="archive",viewActive=false,atlasActive=false;
  function setAtlasActive(value){atlasActive=value;if(value)atlas.show();else atlas.hide();}
  function setLayout(value){
    archiveLayout=value==="board"?"board":"archive";
    archiveList.hidden=archiveLayout==="board";
    boardPanel.hidden=archiveLayout!=="board";
    for(const b of viewButtons)b.setAttribute("aria-pressed",String(b.dataset.notesLayout===archiveLayout));
    if(viewActive&&archiveLayout==="board"){atlas.connect();board.show();}else board.hide();
    renderArchive();
  }
  viewButtons.forEach(b=>b.addEventListener("click",()=>setLayout(b.dataset.notesLayout)));
  function setViewActive(value){viewActive=value;if(value&&archiveLayout==="board"){atlas.connect();board.show();}else board.hide();}
  const list = dialog.querySelector("[data-notes-list]");
  const status = dialog.querySelector("[data-notes-status]");
  const filter = dialog.querySelector("[data-notes-filter]");
  const title = dialog.querySelector("[data-notes-work-title]");
  const byline = dialog.querySelector("[data-notes-byline]");
  const projectLabel = dialog.querySelector("[data-notes-project]");
  const submit = form.querySelector("[type=submit]");
  const closeButton = dialog.querySelector("[data-notes-close]");
  let scope = null, unsubscribe = null, revision = 0, notes = [], loaded = false, loadError = false;
  let work = null, editingId = "", dirty = false, busy = false, opener = null,bibliographyDirty=false;
  let archiveWorks=[],archiveCollections=[],archiveCollection="all",archiveReady=false,detached=false;
  const current = (token, target) => token === revision && work?.id === target && dialog.open;
  function message(text, error=false) {status.textContent=text;status.dataset.error=String(error);}
  function setBusy(value) {
    busy = value;
    for (const field of form.elements) field.disabled = value;
    closeButton.disabled = value;
    list.querySelectorAll("button").forEach(b=>b.disabled=value);
    submit.disabled=value||(detached&&!editingId)||(!editingId&&!bibliographyReady());
    if(defaultsButton)defaultsButton.disabled=value||!work||detached||Boolean(editingId)||!bibliographyAvailable();
    submit.textContent = value ? "Guardando…" : editingId ? "Guardar cambios" : "Guardar nota";
  }
  function updateLocator() {form.elements.locatorValue.required=form.elements.type.value==="quote";}
  const defaultsButton=form.querySelector("[data-notes-save-bibliography]");
  const defaultsStatus=form.querySelector("[data-notes-bibliography-status]");
  function setBibliography(n){
    const saved=work?getBibliography(work.id):null;
    writeBibliographyFields(form,n||workBibliographicDefaults(work,saved));
    defaultsButton.disabled=!work||detached||Boolean(n)||!bibliographyAvailable();
    defaultsStatus.textContent=n?"Datos históricos de esta anotación.":!bibliographyReady()?"Cargando ficha bibliográfica privada…":!bibliographyAvailable()?"No se pudo cargar la ficha privada; se usan datos de la obra.":saved?"Ficha privada reutilizada.":work?"Datos disponibles de la obra; confirme los campos pendientes.":"";
  }
  function refreshBibliography(){
    if(work&&dialog.open&&!editingId&&!busy){
      if(!bibliographyDirty)setBibliography(null);
      else if(!bibliographyAvailable())defaultsStatus.textContent="No se pudo cargar la ficha privada; revise estos datos.";
      submit.disabled=detached||!bibliographyReady();
    }
    defaultsButton.disabled=!work||detached||Boolean(editingId)||!bibliographyAvailable()||busy;
  }
  defaultsButton.addEventListener("click",async()=>{
    if(!scope||!work||detached||editingId||busy||!bibliographyAvailable())return;
    const token=revision,target=work.id,uid=scope.uid;
    const value=readBibliographyFields(form);
    if(!window.confirm("¿Guardar estos datos como ficha privada para futuras notas de esta obra en todos sus proyectos? Las notas anteriores no cambiarán."))return;
    setBusy(true);message("Guardando ficha bibliográfica…");
    try{await saveBibliography(uid,target,value);if(current(token,target)){defaultsStatus.textContent="Ficha privada guardada.";message("Ficha bibliográfica guardada. No se ha guardado aún el texto de la nota.");}}
    catch{if(current(token,target))message("No se pudo guardar la ficha. Revise el formato APA y los campos.",true);}
    finally{if(current(token,target)){setBusy(false);defaultsButton.disabled=false;}}
  });
  async function copyApa(value,rich){
    const token=revision,target=work?.id;
    try{
      if(navigator.clipboard?.write&&typeof ClipboardItem!=="undefined"){
        try{await navigator.clipboard.write([new ClipboardItem({"text/plain":new Blob([value],{type:"text/plain"}),"text/html":new Blob([rich],{type:"text/html"})})]);}
        catch{await navigator.clipboard.writeText(value);}
      }else await navigator.clipboard.writeText(value);
      if(current(token,target))message("Copiado.");
    }catch{if(current(token,target))message("No se pudo copiar. Seleccione el texto de la vista previa.",true);}
  }
  function apaPanel(n){
    const panel=element("details","notes-apa");
    panel.append(element("summary","","Citas y referencia · APA 7"));
    const mode=element("select","");
    mode.setAttribute("aria-label","Estilo de cita");
    for(const [v,t] of [["parenthetical","Parentética"],["narrative","Narrativa"]]){const opt=element("option","",t);opt.value=v;mode.append(opt);}
    const preview=element("div","notes-apa-preview");
    panel.append(mode,preview);
    function draw(){
      preview.replaceChildren();
      const f=formatApa(n,{mode:mode.value});
      for(const warning of f.warnings)preview.append(element("small","notes-apa-warning",warning));
      if(f.citationReady){
        const text=element(f.block?"blockquote":"p","notes-body",f.text);
        preview.append(text,button(n.type==="quote"?"Copiar cita APA":"Copiar referencia en texto",()=>void copyApa(f.text,f.html)));
        if(n.type!=="quote")preview.append(button("Copiar texto como paráfrasis",()=>{
          if(!window.confirm("Use esta opción solo si el texto expresa ideas de la fuente, no reflexiones propias."))return;
          const p=formatApa(n,{mode:mode.value,asParaphrase:true});void copyApa(p.text,p.html);
        }));
      }
      if(f.referenceReady)preview.append(element("p","notes-body",f.reference),button("Copiar referencia bibliográfica",()=>void copyApa(f.reference,f.referenceHtml)));
      else preview.append(button("Completar datos APA",()=>{beginEdit(n);form.querySelector("[data-apa-fields]").open=true;}));
    }
    mode.addEventListener("change",draw);draw();return panel;
  }
  function resetForm() {
    form.reset();editingId="";dirty=false;bibliographyDirty=false;updateLocator();setBibliography(null);
    form.querySelector("[data-notes-form-title]").textContent="Nueva anotación";
    form.querySelectorAll("details").forEach(d=>d.open=false);
    submit.textContent="Guardar nota";submit.disabled=detached||!bibliographyReady();
  }
  function clear() {
    if (unsubscribe) unsubscribe();
    unsubscribe=null;revision++;scope=null;notes=[];loaded=false;loadError=false;
    work=null;opener=null;detached=false;setBusy(false);resetForm();list.replaceChildren();
    board.clear();atlas.clear();atlasActive=false;viewActive=false;archiveLayout="archive";archiveList.hidden=false;boardPanel.hidden=true;
    for(const b of viewButtons)b.setAttribute("aria-pressed",String(b.dataset.notesLayout==="archive"));
    archiveWorks=[];archiveCollections=[];archiveCollection="all";archiveReady=false;
    exportPanel.open=false;exportScope.value="all";updateExport();
    archiveSearch.value="";archiveType.value="all";archivePinned.checked=false;archiveDetached.checked=false;
    archiveWork.replaceChildren(new Option("Todas las lecturas","all"));archiveList.replaceChildren();archiveStatus.textContent="";
    title.textContent="";byline.textContent="";projectLabel.textContent="";message("");
    if(dialog.open) dialog.close();
    refreshCounts();
  }
  function setArchiveContext(works,collections,collection,ready=true){
    archiveWorks=works.slice();archiveCollections=collections.slice();archiveCollection=collection;archiveReady=ready;
    renderArchive();
  }
  function filteredNotes(){
    return selectProjectNotes(notes,archiveWorks,{query:archiveSearch.value,type:archiveType.value,
      collection:archiveDetached.checked?"detached":archiveCollection,pinned:archivePinned.checked,workId:archiveWork.value});
  }
  function exportSelection(){return exportScope.value==="filtered"?filteredNotes():notes;}
  function exportAllowed(){return Boolean(scope&&loaded&&archiveReady&&!loadError&&auth?.currentUser?.uid===scope.uid&&auth.currentUser.emailVerified===true);}
  function updateExport(){
    const allowed=exportAllowed(),count=allowed?exportSelection().length:0;
    exportButtons.forEach(b=>b.disabled=!allowed||!count);
    exportStatus.textContent=allowed?count+" anotaciones disponibles · solo datos del cuaderno cargado.":"Exportación disponible cuando termine de cargar el cuaderno.";
  }
  exportScope.addEventListener("change",updateExport);
  for(const b of exportButtons)b.addEventListener("click",()=>{
    if(!exportAllowed())return;
    const selected=exportSelection();
    if(!selected.length)return;
    try{
      const {filename,blob}=notebookFile({projectTitle:scope.projectTitle,notes:selected,works:archiveWorks,collections:archiveCollections,
        scopeLabel:exportScope.value==="filtered"?"Vista filtrada":"Proyecto completo"},b.dataset.notesExportFormat);
      const url=URL.createObjectURL(blob),a=document.createElement("a");
      try{a.href=url;a.download=filename;document.body.append(a);a.click();}
      finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
      exportStatus.textContent="Descarga solicitada · "+selected.length+" anotaciones.";
    }catch{exportStatus.textContent="No se pudo preparar el archivo. Intente exportar un conjunto más pequeño o use Markdown.";}
  });
  function renderArchive(){
    archiveList.replaceChildren();updateExport();
    if(!scope){atlas.setNotes([]);board.setNotes([],[]);archiveStatus.textContent="Seleccione un proyecto.";return;}
    if(loadError){atlas.setNotes([]);board.setNotes([],[]);archiveStatus.textContent="No se pudieron cargar las notas.";return;}
    if(!loaded||!archiveReady){atlas.setNotes([]);board.setNotes([],[]);archiveStatus.textContent="Cargando cuaderno privado…";return;}
    const old=archiveWork.value;
    const allGroups=groupProjectNotes(notes,archiveWorks,archiveCollections);
    archiveWork.replaceChildren(new Option("Todas las lecturas","all"),...allGroups.map(g=>new Option(g.title,g.id)));
    archiveWork.value=allGroups.some(g=>g.id===old)?old:"all";
    const visible=filteredNotes();updateExport();
    board.setNotes(notes,visible);
    atlas.setNotes(selectProjectNotes(notes,archiveWorks,{collection:archiveCollection}));
    const groups=groupProjectNotes(visible,archiveWorks,archiveCollections);
    archiveStatus.textContent=visible.length+" anotaciones · "+groups.length+" fuentes"+(archiveDetached.checked?" · Lecturas retiradas":"");
    if(archiveLayout==="board")return;
    if(!groups.length){archiveList.append(element("p","notes-empty","No hay anotaciones que coincidan. Cree una desde una lectura o cambie los filtros."));return;}
    for(const g of groups){
      const section=element("section","notes-archive-group");
      const head=element("header","notes-archive-source");
      head.append(element("small","",g.collection),element("h4","",g.title),element("p","",[g.authors,g.year].filter(Boolean).join(" · ")));
      section.append(head);
      const grid=element("div","notes-archive-grid");
      for(const n of g.notes){
        const card=element("article","notes-card");
        card.dataset.noteType=n.type;
        const meta=element("div","notes-card-meta");
        meta.append(element("span","notes-kind-label",labels[n.type]||"Anotación"));
        if(n.locator?.value)meta.append(element("span","",(locLabels[n.locator.type]||"")+" "+n.locator.value));
        if(n.pinned)meta.append(element("span","","Destacada"));
        card.append(meta);
        if(n.title)card.append(element("h5","",n.title));
        card.append(element(n.type==="quote"?"blockquote":"p","notes-body notes-archive-preview",n.body));
        if(n.tags?.length){const tags=element("div","notes-tags");n.tags.forEach(t=>tags.append(element("span","",t)));card.append(tags);}
        const action=button("Abrir anotación",()=>{
          const target=g.work||{...n.source,id:g.id};
          open(target,action,!g.work,n.id);
        });
        card.append(action);grid.append(card);
      }
      section.append(grid);archiveList.append(section);
    }
  }
  for(const control of [archiveSearch,archiveType,archiveWork,archivePinned,archiveDetached]){
    control.addEventListener(control===archiveSearch?"input":"change",renderArchive);
  }
  function refreshCounts() {
    for(const btn of workList.querySelectorAll("[data-project-work-notes]")){
      const count=notes.filter(n=>n.source?.workId===btn.dataset.projectWorkNotes).length;
      btn.querySelector("[data-notes-count]").textContent=loaded ? (count ? String(count) : "") : "";
    }
    renderArchive();
  }
  function render() {
    list.replaceChildren();
    if(!work) return;
    if(loadError) {list.append(element("p","notes-empty","No se pudieron cargar las anotaciones. Cierre y vuelva a abrir el proyecto."));return;}
    if(!loaded) {list.append(element("p","notes-empty","Cargando su cuaderno privado…"));return;}
    const items=notes.filter(n=>n.source?.workId===work.id && (filter.value==="all" || n.type===filter.value));
    items.sort((a,b)=>Number(b.pinned)-Number(a.pinned));
    if(!items.length) {list.append(element("p","notes-empty","Todavía no hay anotaciones de este tipo."));return;}
    for(const n of items){
      const article=element("article","notes-card");
      article.dataset.noteType=n.type;
      const meta=element("div","notes-card-meta");
      meta.append(element("span","notes-kind-label",labels[n.type]||"Anotación"));
      if(n.pinned) meta.append(element("span","","Destacada"));
      if(n.locator?.value) meta.append(element("span","", (locLabels[n.locator.type]||"") +" "+n.locator.value));
      article.append(meta);
      if(n.title) article.append(element("h3","",n.title));
      article.append(element(n.type==="quote"?"blockquote":"p","notes-body",n.body));
      const source=[n.source?.authors?.map(a=>a.name).join("; "),n.source?.year,n.edition?.label].filter(Boolean).join(" · ");
      if(source) article.append(element("small","notes-source",source));
      if(n.tags?.length){const tags=element("div","notes-tags");n.tags.forEach(t=>tags.append(element("span","",t)));article.append(tags);}
      const actions=element("div","notes-card-actions");
      const edit=button("Editar",()=>beginEdit(n));
      const remove=button("Eliminar",()=>void removeNote(n));
      edit.disabled=remove.disabled=busy;
      actions.append(edit,remove);article.append(actions,apaPanel(n));list.append(article);
    }
  }
  function allowDiscard() {return !busy && (!dirty || window.confirm("¿Descartar los cambios sin guardar?"));}
  function close() {
    if(!allowDiscard())return;
    work=null;detached=false;resetForm();list.replaceChildren();title.textContent="";byline.textContent="";projectLabel.textContent="";message("");
    dialog.close();if(opener?.isConnected)opener.focus();opener=null;
  }
  function selectProject(uid, projectId, projectTitle) {
    clear();
    scope={uid,projectId,projectTitle};board.setScope(scope);atlas.setScope(scope);
    const token=revision;
    try{
      unsubscribe=subscribeResearchNotes(uid,projectId,items=>{
        if(token!==revision)return;
        notes=items;loaded=true;loadError=false;refreshCounts();render();
      },()=>{
        if(token!==revision)return;
        notes=[];loaded=false;loadError=true;refreshCounts();render();
      });
    }catch{loadError=true;render();}
  }
  function open(target, trigger, isDetached=false, focusNote="") {
    if(!scope || !target || !allowDiscard())return;
    work=target;opener=trigger;detached=isDetached;resetForm();filter.value="all";message(isDetached?"Lectura retirada: puede editar las notas existentes, pero no crear otras hasta volver a añadir la obra.":"");
    title.textContent=target.title||"Lectura";
    byline.textContent=[(target.authors||[]).map(a=>typeof a==="string"?a:a.name).join("; "),target.year].filter(Boolean).join(" · ");
    projectLabel.textContent=scope.projectTitle||"Proyecto privado";
    render();if(!dialog.open)dialog.showModal();
    const selected=notes.find(n=>n.id===focusNote&&n.source?.workId===target.id);
    if(selected)beginEdit(selected);else closeButton.focus();
  }
  function beginEdit(n) {
    if(!allowDiscard())return;
    editingId=n.id;form.elements.type.value=n.type;form.elements.noteTitle.value=n.title||"";
    form.elements.body.value=n.body;form.elements.locatorType.value=n.locator?.type||"page";
    form.elements.locatorValue.value=n.locator?.value||"";
    setBibliography(n);
    form.elements.tags.value=(n.tags||[]).join(", ");form.elements.pinned.checked=!!n.pinned;
    form.elements.includeInAtlas.checked=n.includeInAtlas!==false;dirty=false;bibliographyDirty=false;updateLocator();
    form.querySelector("[data-notes-form-title]").textContent="Editar anotación";submit.textContent="Guardar cambios";submit.disabled=false;form.elements.body.focus();
  }
  function payload() {
    const f=form.elements;
    return {...readBibliographyFields(form),type:f.type.value,title:f.noteTitle.value,body:f.body.value,locator:{type:f.locatorType.value,value:f.locatorValue.value},tags:f.tags.value.split(",").map(t=>t.trim()).filter(Boolean),pinned:f.pinned.checked,includeInAtlas:f.includeInAtlas.checked};
  }
  function changed(event){dirty=true;if(event.target.closest("details.notes-edition"))bibliographyDirty=true;updateLocator();}
  form.addEventListener("input",changed);
  form.addEventListener("change",changed);
  form.addEventListener("submit",async event=>{
    event.preventDefault();if(!scope||!work||busy||(detached&&!editingId)||(!editingId&&!bibliographyReady()))return;
    const token=revision,target=work.id,owner=scope,editing=editingId;
    const input=payload();
    try{normalizeNoteInput(input);}catch{message("Revise el contenido, el localizador de la cita y la longitud de los campos.",true);return;}
    setBusy(true);message("Guardando en su espacio privado…");
    try{
      if(editing)await updateResearchNote(owner.uid,owner.projectId,editing,input);
      else await createResearchNote(owner.uid,owner.projectId,target,input);
      if(current(token,target)){resetForm();message("Anotación guardada.");}
    }catch{if(current(token,target))message("No se pudo guardar. Su borrador sigue aquí; inténtelo de nuevo.",true);}
    finally{if(current(token,target)){setBusy(false);render();}}
  });
  async function removeNote(n){
    if(!scope||!work||busy||!window.confirm("¿Eliminar esta anotación de forma permanente?"))return;
    if(editingId===n.id&&!allowDiscard())return;
    const token=revision,target=work.id,owner=scope;
    setBusy(true);message("Eliminando…");
    try{await deleteResearchNote(owner.uid,owner.projectId,n.id);if(current(token,target)){if(editingId===n.id)resetForm();message("Anotación eliminada.");}}
    catch{if(current(token,target))message("No se pudo eliminar la anotación.",true);}
    finally{if(current(token,target)){setBusy(false);render();}}
  }
  filter.addEventListener("change",render);
  dialog.querySelectorAll("[data-notes-jump]").forEach(button=>button.addEventListener("click",()=>{
    if(!dialog.open)return;
    if(button.dataset.notesJump==="top"){dialog.scrollTop=0;closeButton.focus({preventScroll:true});return;}
    const heading=dialog.querySelector('[data-notes-section="'+button.dataset.notesJump+'"]');
    if(heading){heading.focus({preventScroll:true});heading.scrollIntoView({block:"start",behavior:"auto"});}
  }));
  closeButton.addEventListener("click",close);
  dialog.addEventListener("cancel",event=>{event.preventDefault();close();});
  form.querySelector("[data-notes-reset]").addEventListener("click",()=>{if(allowDiscard()){resetForm();message("");}});
  return {selectProject,clear,open,refreshCounts,setArchiveContext,setViewActive,setAtlasActive,refreshBibliography,setLayout};
}
