import { subscribeResearchNotes, createResearchNote, updateResearchNote, deleteResearchNote } from "./research-notes-store.js";
import { NOTE_TYPES, normalizeNoteInput } from "./research-notes-model.js";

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
export function createResearchNotebook({dialog, workList}) {
  const form = dialog.querySelector("form");
  const list = dialog.querySelector("[data-notes-list]");
  const status = dialog.querySelector("[data-notes-status]");
  const filter = dialog.querySelector("[data-notes-filter]");
  const title = dialog.querySelector("[data-notes-work-title]");
  const byline = dialog.querySelector("[data-notes-byline]");
  const projectLabel = dialog.querySelector("[data-notes-project]");
  const submit = form.querySelector("[type=submit]");
  const closeButton = dialog.querySelector("[data-notes-close]");
  let scope = null, unsubscribe = null, revision = 0, notes = [], loaded = false, loadError = false;
  let work = null, editingId = "", dirty = false, busy = false, opener = null;
  const current = (token, target) => token === revision && work?.id === target && dialog.open;
  function message(text, error=false) {status.textContent=text;status.dataset.error=String(error);}
  function setBusy(value) {
    busy = value;
    for (const field of form.elements) field.disabled = value;
    closeButton.disabled = value;
    list.querySelectorAll("button").forEach(b=>b.disabled=value);
    submit.textContent = value ? "Guardando…" : editingId ? "Guardar cambios" : "Guardar nota";
  }
  function updateLocator() {form.elements.locatorValue.required=form.elements.type.value==="quote";}
  function resetForm() {
    form.reset();editingId="";dirty=false;updateLocator();
    form.querySelector("[data-notes-form-title]").textContent="Nueva anotación";
    submit.textContent="Guardar nota";
  }
  function clear() {
    if (unsubscribe) unsubscribe();
    unsubscribe=null;revision++;scope=null;notes=[];loaded=false;loadError=false;
    work=null;opener=null;setBusy(false);resetForm();list.replaceChildren();
    title.textContent="";byline.textContent="";projectLabel.textContent="";message("");
    if(dialog.open) dialog.close();
    refreshCounts();
  }
  function refreshCounts() {
    for(const btn of workList.querySelectorAll("[data-project-work-notes]")){
      const count=notes.filter(n=>n.source?.workId===btn.dataset.projectWorkNotes).length;
      btn.querySelector("[data-notes-count]").textContent=loaded ? (count ? String(count) : "") : "";
    }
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
      meta.append(element("span","",labels[n.type]||"Anotación"));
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
      actions.append(edit,remove);article.append(actions);list.append(article);
    }
  }
  function allowDiscard() {return !busy && (!dirty || window.confirm("¿Descartar los cambios sin guardar?"));}
  function close() {
    if(!allowDiscard())return;
    work=null;resetForm();list.replaceChildren();title.textContent="";byline.textContent="";projectLabel.textContent="";message("");
    dialog.close();if(opener?.isConnected)opener.focus();opener=null;
  }
  function selectProject(uid, projectId, projectTitle) {
    clear();
    scope={uid,projectId,projectTitle};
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
  function open(target, trigger) {
    if(!scope || !target || !allowDiscard())return;
    work=target;opener=trigger;resetForm();filter.value="all";message("");
    title.textContent=target.title||"Lectura";
    byline.textContent=[(target.authors||[]).map(a=>typeof a==="string"?a:a.name).join("; "),target.year].filter(Boolean).join(" · ");
    projectLabel.textContent=scope.projectTitle||"Proyecto privado";
    render();if(!dialog.open)dialog.showModal();closeButton.focus();
  }
  function beginEdit(n) {
    if(!allowDiscard())return;
    editingId=n.id;form.elements.type.value=n.type;form.elements.noteTitle.value=n.title||"";
    form.elements.body.value=n.body;form.elements.locatorType.value=n.locator?.type||"page";
    form.elements.locatorValue.value=n.locator?.value||"";
    for(const [name,key] of [["editionLabel","label"],["editionYear","year"],["originalYear","originalYear"],["translator","translator"],["publisher","publisher"],["editionUrl","url"]])form.elements[name].value=n.edition?.[key]??"";
    form.elements.tags.value=(n.tags||[]).join(", ");form.elements.pinned.checked=!!n.pinned;
    form.elements.includeInAtlas.checked=n.includeInAtlas!==false;dirty=false;updateLocator();
    form.querySelector("[data-notes-form-title]").textContent="Editar anotación";submit.textContent="Guardar cambios";form.elements.body.focus();
  }
  function payload() {
    const f=form.elements;
    return {type:f.type.value,title:f.noteTitle.value,body:f.body.value,locator:{type:f.locatorType.value,value:f.locatorValue.value},edition:{label:f.editionLabel.value,year:f.editionYear.value,originalYear:f.originalYear.value,translator:f.translator.value,publisher:f.publisher.value,url:f.editionUrl.value},tags:f.tags.value.split(",").map(t=>t.trim()).filter(Boolean),pinned:f.pinned.checked,includeInAtlas:f.includeInAtlas.checked};
  }
  form.addEventListener("input",()=>{dirty=true;updateLocator();});
  form.addEventListener("change",()=>{dirty=true;updateLocator();});
  form.addEventListener("submit",async event=>{
    event.preventDefault();if(!scope||!work||busy)return;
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
  closeButton.addEventListener("click",close);
  dialog.addEventListener("cancel",event=>{event.preventDefault();close();});
  form.querySelector("[data-notes-reset]").addEventListener("click",()=>{if(allowDiscard()){resetForm();message("");}});
  return {selectProject,clear,open,refreshCounts};
}
