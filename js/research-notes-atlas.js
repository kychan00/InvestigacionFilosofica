import {buildNoteAtlas,RELATION_TYPES} from "./research-notes-atlas-model.js";
import {subscribeResearchLinks,saveResearchLink,deleteResearchLink} from "./research-notes-store.js?v=20261128-notebook-v9-audit";
import {renderNoteAtlasGraph} from "./research-notes-atlas-graph.js";
const el=(tag,cls,text)=>{const n=document.createElement(tag);n.className=cls||"";if(text!=null)n.textContent=text;return n;};
const brief=(v,max=32)=>{const s=String(v||"");return s.length>max?s.slice(0,max-1)+"…":s;};
const noteLabel=n=>n.title||brief(n.body,52)||"Anotación";
const author=n=>(n.source?.authors||[]).map(a=>a.name).join("; ");
export function createNotesAtlas({panel,onOpen,onLinks=()=>{}}){
 const graph=panel.querySelector("[data-note-atlas-graph]"),list=panel.querySelector("[data-note-atlas-list]"),status=panel.querySelector("[data-note-atlas-status]"),form=panel.querySelector("form"),suggest=panel.querySelector("[data-note-atlas-suggestions]");
 const from=form.elements.fromId,to=form.elements.toId;
 let owner=null,unsub=null,revision=0,active=false,loaded=false,failed=false,busy=false,notes=[],links=[];
 function say(s){status.textContent=s;}
 function disableFields(v){for(const field of form.elements)field.disabled=v;}
 function lock(v){busy=v;disableFields(v);}
 function clear(){
  if(unsub)unsub();unsub=null;revision++;active=false;owner=null;loaded=false;failed=false;notes=[];links=[];lock(false);
  form.reset();from.replaceChildren();to.replaceChildren();graph.replaceChildren();list.replaceChildren();say("");onLinks([]);
 }
 function setScope(s){clear();owner=s;}
 function connect(){
  if(!owner)return;
  if(!unsub){const token=revision;
    try{unsub=subscribeResearchLinks(owner.uid,owner.projectId,items=>{
      if(token!==revision)return;links=items;loaded=true;failed=false;onLinks(links);render();
    },()=>{if(token===revision){failed=true;loaded=false;links=[];onLinks([]);render();}});}catch{failed=true;}
  }
 }
 function show(){active=true;connect();render();}
 function hide(){active=false;}
 function setNotes(items){notes=items;if(active)render();}
 function options(select,items){
  const old=select.value;select.replaceChildren(new Option("Seleccione una nota",""),...items.map(n=>new Option(brief(noteLabel(n),60)+" · "+brief(author(n),32),n.id)));
  select.value=items.some(n=>n.id===old)?old:"";
 }
 function render(){
  if(!active)return;
  graph.replaceChildren();list.replaceChildren();
  if(!loaded){say(failed?"No se pudieron cargar relaciones privadas. Vuelva a abrir el proyecto.":"Cargando relaciones privadas…");disableFields(true);return;}
  const data=buildNoteAtlas(notes,links,{suggestions:suggest.checked});
  options(from,data.notes);options(to,data.notes);
  disableFields(busy||data.notes.length<2);
  say(data.notes.length+" de "+data.total+" notas · "+data.manual.length+" relaciones manuales · "+data.suggested.length+" afinidades sugeridas"+(data.total>data.notes.length?" · límite visual de 90; filtre por colección":""));
  if(!data.notes.length){graph.append(el("p","notes-empty","No hay notas incluidas en este Atlas. Active «Incluir en el Atlas» desde una anotación."));return;}
  renderNoteAtlasGraph(graph,data);
  const byId=new Map(data.notes.map(n=>[n.id,n]));
  const sources=el("details","note-atlas-details");sources.append(el("summary","", "Abrir anotaciones ("+data.notes.length+")"));
  for(const n of data.notes){const b=el("button","",noteLabel(n)+" · "+author(n));b.type="button";b.addEventListener("click",()=>onOpen(n,b));sources.append(b);}
  list.append(sources);
  for(const l of [...data.manual,...data.suggested]){
    const card=el("article","note-atlas-relation"),manual=l.kind!=="suggested";
    card.append(el("strong","",manual?RELATION_TYPES[l.type]+" · Manual":"Afinidad léxica · Sugerida"),el("p","",noteLabel(byId.get(l.fromId))+" → "+noteLabel(byId.get(l.toId))));
    if(manual&&l.description)card.append(el("p","",l.description));
    if(!manual)card.append(el("small","","Términos compartidos: "+l.terms.join(", ")+" · no implica influencia ni acuerdo filosófico."));
    const action=el("button","",manual?"Eliminar relación":"Usar como relación manual");action.type="button";action.disabled=busy;
    action.addEventListener("click",()=>{
      if(manual)void remove(l);
      else{from.value=l.fromId;to.value=l.toId;form.elements.type.value="affinity";form.elements.description.value="";from.focus();}
    });card.append(action);list.append(card);
  }
 }
 async function remove(l){
  if(!owner||busy||!window.confirm("¿Eliminar esta relación? Las notas se conservan."))return;
  const token=revision,s=owner;lock(true);
  let feedback="";
  try{await deleteResearchLink(s.uid,s.projectId,l.fromId,l.toId);feedback="Relación eliminada.";}
  catch{feedback="No se pudo eliminar la relación.";}
  finally{if(token===revision){lock(false);render();say(feedback);}}
 }
 form.addEventListener("submit",async e=>{
  e.preventDefault();if(!owner||busy||!loaded)return;
  const token=revision,s=owner,input={fromId:from.value,toId:to.value,type:form.elements.type.value,description:form.elements.description.value};
  if(!input.fromId||!input.toId||input.fromId===input.toId){say("Seleccione dos anotaciones diferentes.");return;}
  lock(true);
  let feedback="";
  try{await saveResearchLink(s.uid,s.projectId,input);if(token===revision){form.elements.description.value="";feedback="Relación guardada.";}}
  catch{feedback="No se pudo guardar. Compruebe las notas y el límite de 30 relaciones por nota.";}
  finally{if(token===revision){lock(false);render();say(feedback);}}
 });
 suggest.addEventListener("change",render);
 return {setScope,clear,show,hide,setNotes,connect};
}
