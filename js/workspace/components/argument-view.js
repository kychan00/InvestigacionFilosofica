import {createElement as el} from "../../shared/dom/elements.js";
import {createScopeLifecycle} from "../../shared/lifecycle/scope.js";
import {createButton} from "../../shared/ui/button.js";
import {ARGUMENT_KINDS,RELATION_PREDICATES} from "../application/argument-register.js";
import {equalRepositoryPayload as equal} from "../application/workspace-repository-contract.js";
import {clearRetiredReadingContent as scrub} from "./reading-private-dom.js";

const labels={position:"Posición",argument:"Argumento",objection:"Objeción",response:"Respuesta",concept:"Concepto",problem:"Problema"};
const predicates={supports:"Apoya",objects_to:"Objeta",responds_to:"Responde a",qualifies:"Matiza",reframes:"Reformula",transforms:"Transforma",presupposes:"Presupone",opens_problem:"Abre problema",exemplifies:"Ejemplifica",compares:"Compara"};
export function createArgumentView({register,concepts,readProjection,allocateId,canEdit=()=>true,onChange=()=>{}},doc=globalThis.document){
 if(register?.identity?.synthetic!==true||!equal(register.identity,concepts?.identity)||![readProjection,allocateId,canEdit,onChange].every(f=>typeof f==="function"))throw TypeError("Registro sintético requerido.");
 const E=(tag,props)=>el(tag,props,doc),life=createScopeLifecycle(),scope=register.identity.scope;
 let contentLife=createScopeLifecycle(),kind="position",selected="",editing=false,disposed=false,composing=new Set(),save=null,cancel=null;
 const button=(props,owner=life)=>{const b=createButton(props,doc);owner.addCleanup(()=>b.destroy());return b;};
 const select=(label,choices)=>E("select",{className:"if-ui-input",attrs:{"aria-label":label},children:choices.map(([value,text])=>E("option",{text,attrs:{value}}))});
 const field=(label,input)=>E("label",{className:"if-ws-reading-field",children:[E("span",{text:label}),input]});
 const input=(label,value="",multiline=true,owner=contentLife)=>{
  const node=E(multiline?"textarea":"input",{className:"if-ui-input",attrs:{"aria-label":label,...(multiline?{rows:3}:{type:"text"}),autocomplete:"off"}});
  node.value=value??"";
  owner.listen(node,"compositionstart",()=>{composing.add(node);syncComposition();});
  owner.listen(node,"compositionend",()=>{composing.delete(node);syncComposition();});return node;
 };
 const type=select("Tipo argumental",[["position","Posiciones"],["argument","Argumentos"]]);
 const records=select("Registro argumental",[]),revision=select("Revisión argumental",[]);
 const content=E("div",{className:"if-ws-concept-content"}),feedback=E("p",{attrs:{role:"status","aria-live":"polite"}});
 const add=button({label:"Nueva posición",variant:"primary",onPress:()=>open(null)});
 const edit=button({label:"Editar formulación argumental",onPress:()=>{if(selected)open(register.get(kind,selected));}});
 const element=E("section",{className:"if-ws-protocol-view if-ws-concept-view",attrs:{"aria-label":"Posiciones y argumentos"},children:[
  E("h2",{text:"Posiciones y argumentos"}),E("p",{className:"if-ws-kicker",text:"Datos ficticios · argumentos, objeciones y respuestas con relaciones declaradas, no inferidas. Conclusión y premisas opcionales."}),
  field("Tipo argumental",type),field("Registro argumental",records),field("Consultar revisión",revision),
  E("div",{className:"if-ws-reading-actions",children:[add.element,edit.element]}),feedback,content]});
 const nullable=v=>v.trim()?v:null;
 const refKey=ref=>ref.kind+":"+ref.id;
 const short=v=>v.length>160?v.slice(0,157)+"…":v;
 const labelOf=r=>labels[r.kind==="argument"?r.data.kind:r.kind]+" · "+short(r.kind==="concept"?r.data.label:r.kind==="problem"?(r.data.questionLink?"Pregunta del proyecto":r.data.formulation):r.data.statement);
 function nodes(exclude=null){
  return ["concept","problem","position","argument"].flatMap(k=>(["concept","problem"].includes(k)?concepts:register).list(k)).filter(r=>!exclude||r.kind!==exclude.kind||r.id!==exclude.id).map(r=>({key:r.kind+":"+r.id,ref:{kind:r.kind,...scope,id:r.id},label:labelOf(r)}));
 }
 function sources(){
  const p=readProjection();if(!equal(p?.identity,register.identity)||typeof p.entries!=="function")throw Error("Cuaderno no disponible.");
  return [...p.entries("workRef"),...p.entries("noteRef")].map(e=>({key:e.id,ref:e.payload.ref,label:e.title+" · "+e.detail}));
 }
 function clear(){
  for(const n of Array.from(content.children))scrub(n);contentLife.dispose();contentLife=createScopeLifecycle();content.replaceChildren();composing.clear();save=null;cancel=null;
 }
 function syncComposition(){save?.update({disabled:composing.size>0});cancel?.update({disabled:composing.size>0});}
 function setEditing(v){
  editing=v;type.disabled=v;records.disabled=v;revision.disabled=v;
  add.update({label:kind==="position"?"Nueva posición":"Nuevo argumento",disabled:v});
  edit.update({disabled:v||!selected||revision.value!==String(register.get(kind,selected).revision)});
 }
 function options(node,choices,value){for(const n of Array.from(node.children))scrub(n);node.replaceChildren(...choices.map(([key,text])=>E("option",{text,attrs:{value:key}})));node.value=value;}
 function render(){
  clear();if(!selected){content.append(E("p",{text:"Todavía no hay formulaciones."}));setEditing(false);return;}
  const rows=register.history(kind,selected),row=rows.find(r=>String(r.revision)===revision.value)??rows.at(-1),d=row.data;
  const ns=nodes(),ss=sources(),targetLabel=ref=>ns.find(n=>equal(n.ref,ref))?.label??"Objeto no disponible";
  const sourceLabel=ref=>ss.find(n=>equal(n.ref,ref))?.label??"Fuente no disponible";
  const detail=[["Clase",labels[row.kind==="argument"?d.kind:row.kind]],["Formulación",d.statement],["Atribución",d.attribution??"Formulación propia"],
   ["Problema vinculado",d.problemRef?targetLabel(d.problemRef):"Ninguno"],...d.evidenceRefs.map(ref=>["Evidencia declarada (referencia actual)",sourceLabel(ref)]),
   ...(row.kind==="argument"?[...d.premises.map((p,i)=>["Premisa "+(i+1),p.text]),["Conclusión",d.conclusion??"Sin conclusión formulada"]]:[]),
   ...d.links.flatMap(l=>[[predicates[l.predicate],targetLabel(l.to)],...l.evidenceRefs.map(ref=>["Evidencia de relación",sourceLabel(ref)])])];
  content.append(E("dl",{className:"if-ws-protocol-details",children:detail.flatMap(([label,text])=>[E("dt",{text:label}),E("dd",{text})])}));setEditing(false);
 }
 function refresh({keepRevision=false}={}){
  if(disposed||editing)return false;
  const list=register.list(kind),previous=revision.value;selected=list.some(r=>r.id===selected)?selected:list[0]?.id??"";
  options(records,list.length?list.map(r=>[r.id,labelOf(r)]):[["","Sin registros"]],selected);
  const versions=selected?register.history(kind,selected).slice().reverse():[];
  options(revision,versions.length?versions.map(r=>[String(r.revision),"Revisión "+r.revision]):[["","Sin revisiones"]],keepRevision&&versions.some(r=>String(r.revision)===previous)?previous:versions.length?String(versions[0].revision):"");
  render();return true;
 }
 // Repeated evidence uses typed references, one row per choice. Preserve an
 // unavailable previously recorded reference; the domain decides if it is writable.
 function evidenceFields(initial,owner){
  const container=E("div",{className:"if-ws-concept-definitions"}),entries=[];
  function addSource(old=null){
   if(composing.size)return;
   if(entries.length>=20){feedback.textContent="Máximo de 20 referencias.";return;}
   const choices=sources();if(old&&!choices.some(c=>equal(c.ref,old)))choices.push({key:refKey(old),ref:old,label:"Fuente no disponible (registrada)"});
   const s=select("Referencia de evidencia",[["","Seleccione referencia"],...choices.map(c=>[c.key,c.label])]);s.value=old?refKey(old):"";
   const local=createScopeLifecycle();owner.addCleanup(()=>local.dispose());
   const entry={read:()=>{const chosen=choices.find(c=>c.key===s.value);if(!chosen)throw Error("Seleccione evidencia");return chosen.ref;}};
   const box=E("div",{className:"if-ws-reading-field",children:[field("Referencia de evidencia",s)]});
   const remove=button({label:"Quitar evidencia",variant:"ghost",onPress(){if(composing.size)return;entries.splice(entries.indexOf(entry),1);scrub(box);local.dispose();box.remove();}},local);
   box.append(remove.element);entries.push(entry);container.append(box);
  }
  for(const ref of initial)addSource(ref);
  const addEvidence=button({label:"Añadir evidencia",variant:"ghost",onPress:()=>addSource()},owner);
  return {element:E("fieldset",{className:"if-ws-concept-definition",children:[E("legend",{text:"Evidencia (opcional)"}),container,addEvidence.element]}),read:()=>entries.map(e=>e.read())};
 }
 function open(prior){
  if(disposed||editing||!canEdit())return;
  clear();const k=kind,key=prior?.id??allocateId(),d=prior?.data??{statement:"",attribution:null,problemRef:null,evidenceRefs:[],links:[],kind:"argument",premises:[],conclusion:null};
  const form=E("section",{className:"if-ws-reading-form",attrs:{"aria-label":"Edición argumental"}});
  const statement=input("Formulación argumental",d.statement),attribution=input("Atribución argumental",d.attribution,false);
  const targets=nodes({kind:k,id:key}),problems=targets.filter(t=>t.ref.kind==="problem");
  const problem=select("Problema vinculado",[["","Ninguno"],...problems.map(t=>[t.key,t.label])]);problem.value=d.problemRef?refKey(d.problemRef):"";
  const ev=evidenceFields(d.evidenceRefs,contentLife);
  let cls=null,conclusion=null,premises=[];
  if(k==="argument"){
   cls=select("Clase de argumento",ARGUMENT_KINDS.map(v=>[v,labels[v]]));cls.value=d.kind;
   form.append(field("Clase de argumento",cls));
  }
  form.append(field("Formulación argumental",statement),field("Atribución (opcional)",attribution),field("Problema (opcional)",problem),ev.element);
  if(k==="argument"){
   const box=E("div",{className:"if-ws-concept-definitions"});
   function addPremise(old=null){
    if(composing.size)return;if(premises.length>=30){feedback.textContent="Máximo de 30 premisas.";return;}
    const local=createScopeLifecycle();contentLife.addCleanup(()=>local.dispose());
    const p=input("Texto de premisa",old?.text,true,local),entry={id:old?.id??allocateId(),read:()=>p.value};
    const wrap=E("div",{className:"if-ws-reading-field",children:[field("Premisa",p)]});
    wrap.append(button({label:"Quitar premisa",variant:"ghost",onPress(){if(composing.size)return;premises.splice(premises.indexOf(entry),1);scrub(wrap);local.dispose();wrap.remove();}},local).element);
    premises.push(entry);box.append(wrap);
   }
   for(const p of d.premises)addPremise(p);
   conclusion=input("Conclusión argumental",d.conclusion);
   form.append(E("fieldset",{className:"if-ws-concept-definition",children:[E("legend",{text:"Premisas en orden (opcionales)"}),box,button({label:"Añadir premisa",variant:"ghost",onPress:()=>addPremise()},contentLife).element]}),field("Conclusión (opcional)",conclusion));
  }
  const linkBox=E("div",{className:"if-ws-concept-definitions"}),links=[];
  function addLink(old=null){
   if(composing.size)return;if(links.length>=30){feedback.textContent="Máximo de 30 relaciones.";return;}
   const local=createScopeLifecycle();contentLife.addCleanup(()=>local.dispose());
   const predicate=select("Predicado de relación",RELATION_PREDICATES.map(v=>[v,predicates[v]]));predicate.value=old?.predicate??(cls?.value==="objection"?"objects_to":cls?.value==="response"?"responds_to":"supports");
   const to=select("Objeto de relación",[["","Seleccione objeto"],...targets.map(t=>[t.key,t.label])]);to.value=old?refKey(old.to):"";
   const e=evidenceFields(old?.evidenceRefs??[],local),linkId=old?.id??allocateId();
   const entry={read(){const target=targets.find(t=>t.key===to.value);if(!target)throw Error("Seleccione objeto");return {id:linkId,predicate:predicate.value,to:target.ref,evidenceRefs:e.read()};}};
   const box=E("fieldset",{className:"if-ws-concept-definition",children:[E("legend",{text:"Relación dirigida"}),field("Desde esta formulación",predicate),field("Hacia",to),e.element]});
   box.append(button({label:"Quitar relación",variant:"ghost",onPress(){if(composing.size)return;links.splice(links.indexOf(entry),1);scrub(box);local.dispose();box.remove();}},local).element);
   links.push(entry);linkBox.append(box);
  }
  for(const l of d.links)addLink(l);
  form.append(E("p",{text:"Una objeción o respuesta necesita un objeto explícito; no se exige completar una secuencia."}),linkBox,button({label:"Añadir relación",variant:"ghost",onPress:()=>addLink()},contentLife).element);
  save=button({label:"Guardar formulación argumental",variant:"primary",onPress(){
   if(disposed||!editing||composing.size||!canEdit())return;
   let row;
   try{
    const data={statement:statement.value,attribution:nullable(attribution.value),problemRef:problems.find(t=>t.key===problem.value)?.ref??null,evidenceRefs:ev.read(),links:links.map(l=>l.read()),...(k==="argument"?{kind:cls.value,premises:premises.map(p=>({id:p.id,text:p.read()})),conclusion:nullable(conclusion.value)}:{})};
    row=prior?register.revise(k,key,{expectedRevision:prior.revision,data}):register.create(k,key,data);
   }catch(error){feedback.textContent=error?.code==="CONFLICT"?"La formulación cambió; conserve su borrador.":error?.code==="LIMIT"?"Límite local alcanzado; se conserva el borrador.":"Revise formulación, evidencias y relaciones; se conserva el borrador.";return;}
   selected=row.id;editing=false;refresh();feedback.textContent="Formulación argumental guardada · revisión "+row.revision+".";edit.element.focus();onChange();
  }},contentLife);
  cancel=button({label:"Cancelar formulación argumental",variant:"ghost",onPress(){if(!disposed&&editing&&!composing.size){editing=false;refresh();feedback.textContent="Edición cancelada.";add.element.focus();}}},contentLife);
  form.append(E("div",{className:"if-ws-reading-actions",children:[save.element,cancel.element]}));content.append(form);setEditing(true);feedback.textContent="";statement.focus();
 }
 life.listen(type,"change",()=>{if(!editing){kind=type.value;selected="";refresh();}});
 life.listen(records,"change",()=>{if(!editing){selected=records.value;refresh();}});
 life.listen(revision,"change",()=>{if(!editing)render();});
 refresh();
 return Object.freeze({element,refresh,get hasPending(){return !disposed&&editing;},destroy(){
  if(disposed)return;disposed=true;try{clear();scrub(element);}finally{try{life.dispose();}finally{element.replaceChildren();element.remove();}}
 }});
}
