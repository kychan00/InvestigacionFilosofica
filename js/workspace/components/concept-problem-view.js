import {createElement as el} from "../../shared/dom/elements.js";
import {createScopeLifecycle} from "../../shared/lifecycle/scope.js";
import {createButton} from "../../shared/ui/button.js";
import {equalRepositoryPayload as equal} from "../application/workspace-repository-contract.js";
import {clearRetiredReadingContent as scrub} from "./reading-private-dom.js";

// Local candidate, no authority or storage. All source choices come from the
// existing notebook projection; no matching by title or automatic attribution.
export function createConceptProblemView({register,readProjection,readProject,allocateId,canEdit=()=>true,onChange=()=>{}},doc=globalThis.document){
 if(register?.identity?.synthetic!==true||![readProjection,readProject,allocateId,canEdit,onChange].every(f=>typeof f==="function"))throw TypeError("Registro sintético requerido.");
 const E=(tag,props)=>el(tag,props,doc),life=createScopeLifecycle();
 let contentLife=createScopeLifecycle(),kind="concept",selected="",editing=false,disposed=false,composing=new Set(),save=null,cancel=null,refreshDraftQuestion=null;
 const own=(props,scope=life)=>{const b=createButton(props,doc);scope.addCleanup(()=>b.destroy());return b;};
 const select=(label,choices)=>E("select",{className:"if-ui-input",attrs:{"aria-label":label},children:choices.map(([value,text])=>E("option",{text,attrs:{value}}))});
 const field=(label,input)=>E("label",{className:"if-ws-reading-field",children:[E("span",{text:label}),input]});
 const text=(label,value="",multiline=false)=>{const input=E(multiline?"textarea":"input",{className:"if-ui-input",attrs:{"aria-label":label,...(multiline?{rows:3}:{type:"text"}),autocomplete:"off"}});input.value=value??"";return input;};
 const types=select("Tipo de registro",[["concept","Conceptos"],["problem","Problemas"]]);
 const records=select("Registro académico",[]);
 const revision=select("Revisión académica",[]);
 const content=E("div",{className:"if-ws-concept-content"});
 const feedback=E("p",{attrs:{role:"status","aria-live":"polite"}});
 const add=own({label:"Nuevo concepto",variant:"primary",onPress:()=>openForm(null)});
 const edit=own({label:"Editar registro",onPress:()=>openForm(register.get(kind,selected))});
 const controls=E("div",{className:"if-ws-reading-actions",children:[add.element,edit.element]});
 const element=E("section",{className:"if-ws-protocol-view if-ws-concept-view",attrs:{"aria-label":"Conceptos y problemas"},children:[
  E("h2",{text:"Conceptos y problemas"}),E("p",{className:"if-ws-kicker",text:"Datos ficticios · registros en memoria. Las atribuciones son declaradas, no verificadas automáticamente."}),
  field("Tipo de registro",types),field("Registro académico",records),field("Consultar revisión",revision),controls,feedback,content]});
 const nullable=v=>v.trim()?v:null;
 const labelOf=r=>r.kind==="concept"?r.data.label:r.data.questionLink?"Pregunta del proyecto":r.data.formulation;
 function clearContent(){
  for(const n of Array.from(content.children))scrub(n);
  contentLife.dispose();contentLife=createScopeLifecycle();content.replaceChildren();composing.clear();save=null;cancel=null;refreshDraftQuestion=null;
 }
 function syncComposition(){const blocked=composing.size>0;save?.update({disabled:blocked});cancel?.update({disabled:blocked});}
 function track(input,scope=contentLife){
  scope.listen(input,"compositionstart",()=>{composing.add(input);syncComposition();});
  scope.listen(input,"compositionend",()=>{composing.delete(input);syncComposition();});return input;
 }
 function setEditing(value){
  editing=value;types.disabled=value;records.disabled=value;revision.disabled=value;
  add.update({disabled:value,label:kind==="concept"?"Nuevo concepto":"Nuevo problema"});
  edit.update({disabled:value||!selected||revision.value!==String(register.get(kind,selected).revision)});
 }
 function options(node,choices,value){
  for(const child of Array.from(node.children))scrub(child);
  node.replaceChildren(...choices.map(([key,label])=>E("option",{text:label,attrs:{value:key}})));node.value=value;
 }
 function sourceChoices(){
  const p=readProjection();
  if(!equal(p?.identity,register.identity)||typeof p.entries!=="function")throw Error("Cuaderno no disponible");
  return [...p.entries("workRef"),...p.entries("noteRef")].map(e=>({key:e.id,ref:e.payload.ref,label:e.title+" · "+e.detail}));
 }
 function sourceLabel(ref){
  const choice=sourceChoices().find(c=>equal(c.ref,ref));
  return choice?.label??"Fuente no disponible";
 }
 function detailRows(r){
  const d=r.data;
  if(r.kind==="problem"){
   return [["Formulación",d.questionLink?"Vínculo a la pregunta vigente del proyecto":d.formulation],
    ...(d.questionLink&&r.revision===register.get("problem",r.id).revision?[["Pregunta vigente (no histórica)",register.describe("problem",r.id,readProject()).formulation??"Sin pregunta registrada."]]:[]),
    ["Contexto",d.context??"Sin contexto"],["Estado",d.status==="active"?"Activo":"Archivado"],
    ["Problema superior",d.parentProblemId?labelOf(register.get("problem",d.parentProblemId)):"Ninguno"]];
  }
  return [["Concepto",d.label],["Idioma",d.language??"Sin registrar"],["Etiquetas",d.tags.join(" · ")||"Sin etiquetas"],
   ...d.definitions.flatMap(def=>def.kind==="ownReflection"?[["Reflexión propia",def.text]]:[
    ["Definición atribuida",def.text],["Autoría declarada",def.attribution],["Fuente actual",sourceLabel(def.sourceRef)],["Localizador declarado",def.locator?def.locator.kind+": "+def.locator.value:"Desconocido"]])];
 }
 function render(){
  clearContent();if(!selected){content.append(E("p",{text:"Todavía no hay registros seleccionados."}));setEditing(false);return;}
  const history=register.history(kind,selected),row=history.find(r=>String(r.revision)===revision.value)??history.at(-1);
  content.append(E("dl",{className:"if-ws-protocol-details",children:detailRows(row).flatMap(([label,value])=>[E("dt",{text:label}),E("dd",{text:value})])}));
  setEditing(false);
 }
 function refresh({keepRevision=false}={}){
  if(disposed)return false;
  if(editing){refreshDraftQuestion?.();return false;}
  const rows=register.list(kind);
  selected=rows.some(r=>r.id===selected)?selected:rows[0]?.id??"";
  options(records,rows.length?rows.map(r=>[r.id,labelOf(r)]):[["","Sin registros"]],selected);
  const previous=revision.value;
  const versions=selected?register.history(kind,selected).slice().reverse():[];
  options(revision,versions.length?versions.map(r=>[String(r.revision),"Revisión "+r.revision]):[["","Sin revisiones"]],
   keepRevision&&versions.some(r=>String(r.revision)===previous)?previous:versions.length?String(versions[0].revision):"");
  render();return true;
 }
 function openForm(prior){
  if(disposed||editing||!canEdit())return;
  clearContent();const rowKind=kind,key=prior?.id??allocateId();
  const form=E("section",{className:"if-ws-reading-form",attrs:{"aria-label":rowKind==="concept"?"Edición de concepto":"Edición de problema"}});
  let collect,first;
  if(rowKind==="concept"){
   const d=prior?.data??{label:"",language:null,tags:[],definitions:[]};
   const name=track(text("Nombre del concepto",d.label)),language=track(text("Idioma del concepto",d.language)),tags=track(text("Etiquetas del concepto",d.tags.join("\n"),true));first=name;
   form.append(field("Nombre del concepto",name),field("Idioma (opcional)",language),field("Etiquetas (una por línea)",tags));
   const defs=E("div",{className:"if-ws-concept-definitions"}),entries=[];
   function addDefinition(old=null){
    if(composing.size)return;
    if(entries.length>=20){feedback.textContent="Máximo de 20 definiciones.";return;}
    const entryLife=createScopeLifecycle();contentLife.addCleanup(()=>entryLife.dispose());
    const defId=old?.id??allocateId();
    const type=select("Clase de definición",[["authorDefinition","Definición atribuida"],["ownReflection","Reflexión propia"]]);type.value=old?.kind??"ownReflection";
    const body=track(text("Texto de definición",old?.text,true),entryLife),author=track(text("Autoría declarada",old?.attribution),entryLife);
    const choices=sourceChoices(),oldRef=old?.sourceRef;
    if(oldRef&&!choices.some(c=>equal(c.ref,oldRef)))choices.push({key:oldRef.kind+":"+oldRef.id,ref:oldRef,label:"Fuente no disponible (registrada)"});
    const source=select("Fuente de definición",[["","Seleccione fuente"],...choices.map(c=>[c.key,c.label])]);source.value=oldRef?oldRef.kind+":"+oldRef.id:"";
    const loc=select("Tipo de localizador",[["","Desconocido"],["page","Página"],["paragraph","Párrafo"],["section","Sección"],["other","Otro"]]);loc.value=old?.locator?.kind??"";
    const locValue=track(text("Localizador de definición",old?.locator?.value),entryLife);
    const attributed=E("div",{className:"if-ws-concept-definitions",children:[field("Autoría declarada",author),field("Fuente del cuaderno",source),field("Tipo de localizador",loc),field("Localizador",locValue)]});
    const box=E("fieldset",{className:"if-ws-concept-definition",children:[E("legend",{text:"Definición o reflexión"}),field("Clase",type),field("Texto",body),attributed]});
    function sync(){attributed.hidden=type.value!=="authorDefinition";locValue.disabled=!loc.value;}
    entryLife.listen(type,"change",sync);entryLife.listen(loc,"change",sync);sync();
    const entry={box,read(){
     const own=type.value==="ownReflection";
     return {id:defId,kind:type.value,text:body.value,attribution:own?null:author.value,sourceRef:own?null:choices.find(c=>c.key===source.value)?.ref??null,locator:own||!loc.value?null:{kind:loc.value,value:locValue.value}};
    }};
    const remove=ownButton("Quitar definición",()=>{if(composing.size)return;entries.splice(entries.indexOf(entry),1);scrub(box);entryLife.dispose();box.remove();},entryLife);
    box.append(remove.element);entries.push(entry);defs.append(box);
   }
   function ownButton(label,onPress,scope){return own({label,onPress,variant:"ghost"},scope);}
   for(const def of d.definitions)addDefinition(def);
   form.append(defs,ownButton("Añadir definición o reflexión",()=>addDefinition(),contentLife).element);
   collect=()=>({label:name.value,language:nullable(language.value),tags:tags.value.split("\n").map(t=>t.trim()).filter(Boolean),definitions:entries.map(e=>e.read())});
  }else{
   const d=prior?.data??{formulation:"",context:null,status:"active",parentProblemId:null,questionLink:false};
   const link=select("Origen de la formulación",[["independent","Formulación independiente"],["linked","Pregunta del proyecto"]]);link.value=d.questionLink?"linked":"independent";first=link;
   const formulation=track(text("Formulación del problema",d.formulation,true)),context=track(text("Contexto del problema",d.context,true));
   const status=select("Estado del problema",[["active","Activo"],["archived","Archivado"]]);status.value=d.status;
   const parent=select("Problema superior",[["","Ninguno"],...register.list("problem").filter(r=>r.id!==key).map(r=>[r.id,labelOf(r)])]);parent.value=d.parentProblemId??"";
   const formulationField=field("Formulación",formulation),question=E("p",{className:"if-ws-protocol-value"});
   function sync(){const linked=link.value==="linked";formulationField.hidden=linked;formulation.disabled=linked;question.hidden=!linked;question.textContent=linked?register.question(readProject())??"Sin pregunta registrada.":"";}
   contentLife.listen(link,"change",sync);refreshDraftQuestion=sync;sync();
   form.append(field("Origen de la formulación",link),formulationField,question,field("Contexto (opcional)",context),field("Estado",status),field("Problema superior (opcional)",parent));
   collect=()=>({formulation:link.value==="linked"?null:formulation.value,context:nullable(context.value),status:status.value,parentProblemId:parent.value||null,questionLink:link.value==="linked"});
  }
  save=own({label:"Guardar registro",variant:"primary",onPress(){
   if(disposed||!editing||composing.size||!canEdit())return;
   try{const data=collect(),row=prior?register.revise(rowKind,key,{expectedRevision:prior.revision,data}):register.create(rowKind,key,data);
    selected=row.id;editing=false;refresh();feedback.textContent="Registro guardado · revisión "+row.revision+".";edit.element.focus();onChange();}
   catch(error){feedback.textContent=error?.code==="CONFLICT"?"El registro cambió; conserve su borrador.":error?.code==="LIMIT"?"Límite local alcanzado; su borrador se conserva.":error?.code==="NOT_FOUND"?"Fuente o problema superior no disponible.":"Revise los campos y la jerarquía; su borrador se conserva.";}
  }},contentLife);
  cancel=own({label:"Cancelar registro",variant:"ghost",onPress(){if(!disposed&&editing&&!composing.size){editing=false;refresh();feedback.textContent="Edición cancelada.";add.element.focus();}}},contentLife);
  form.append(E("div",{className:"if-ws-reading-actions",children:[save.element,cancel.element]}));content.append(form);feedback.textContent="";setEditing(true);first.focus();
 }
 life.listen(types,"change",()=>{if(!editing){kind=types.value;selected="";refresh();}});
 life.listen(records,"change",()=>{if(!editing){selected=records.value;refresh();}});
 life.listen(revision,"change",()=>{if(!editing)render();});
 refresh();
 return Object.freeze({element,refresh,get hasPending(){return !disposed&&editing;},destroy(){
  if(disposed)return;disposed=true;
  try{clearContent();scrub(element);}finally{try{life.dispose();}finally{element.replaceChildren();element.remove();}}
 }});
}
