import {createElement as el} from "../../shared/dom/elements.js";
import {createButton} from "../../shared/ui/button.js";
import {createScopeLifecycle} from "../../shared/lifecycle/scope.js";
import {isNotebookCitationBlock} from "../domain/block-schema.js";
import {prepareReadingBibliographyExport,confirmReadingBibliographyExport} from "../application/reading-bibliography-export.js";

const origins={registered:"Registro bibliográfico",privateRecord:"Ficha privada",historicalCitation:"Captura histórica"};
const key=s=>s.origin==="historicalCitation"?JSON.stringify([s.origin,s.pageId,s.blockId]):JSON.stringify([s.origin,s.ref.projectId,s.ref.id]);
export function createReadingExportView({bibliography,documents=[]},doc=globalThis.document){
 const life=createScopeLifecycle(),stage=createScopeLifecycle(),E=(tag,props)=>el(tag,props,doc);
 const heading=E("h3",{text:"Preparar bibliografía",attrs:{tabindex:-1}});
 const note=E("p",{text:"Datos ficticios. Cerrar esta consulta cancela la revisión local. El archivo JSON contiene metadatos e identidades de las fuentes seleccionadas."});
 const feedback=E("p",{attrs:{role:"status","aria-live":"polite"}});
 const body=E("div",{className:"if-ws-reading-export-items"});
 const element=E("section",{className:"if-ws-reading-export",attrs:{"aria-label":"Exportación bibliográfica"},children:[heading,note,feedback,body]});
 const selected=new Map(),decisions=new Map();
 let review=null,result=null,offset=0,closed=false,output=null;
 const urls=new Map();
 function clearUrls(){for(const url of urls.values())doc.defaultView.URL.revokeObjectURL(url);urls.clear();}
 function clearStage(){
  clearUrls();
  if(output)output.value="";
  output=null;result=null;stage.reset();body.replaceChildren();feedback.textContent="";
 }
 function button(label,onPress,variant="secondary"){
  const b=createButton({label,onPress,variant},doc);stage.addCleanup(()=>b.destroy());return b;
 }
 function checkbox(label,checked,onChange){
  const input=E("input",{attrs:{type:"checkbox","aria-label":label,checked}});
  stage.listen(input,"change",()=>onChange(input.checked,input));
  return E("label",{children:[input,E("span",{text:label})]});
 }
 function inventory(){
  const items=[];
  for(const row of bibliography.list()){
   items.push({selection:{origin:"registered",ref:row.ref},title:row.title});
   if(row.privateStatus!=="absent")items.push({selection:{origin:"privateRecord",ref:row.ref},title:row.title});
  }
  for(const model of documents)for(const block of model.active())if(isNotebookCitationBlock(block))
   items.push({selection:{origin:"historicalCitation",pageId:model.pageId,blockId:block.id},title:block.payload.bibliography?.title||block.payload.sourceSnapshot.title});
  return items;
 }
 function showSelection(){
  clearStage();review=null;decisions.clear();
  const items=inventory(),available=new Set(items.map(i=>key(i.selection)));
  for(const id of selected.keys())if(!available.has(id))selected.delete(id);
  offset=Math.min(offset,Math.max(0,Math.floor((items.length-1)/20)*20));
  const count=E("p",{className:"if-ws-kicker"});
  const next=button("Siguientes fuentes",()=>{offset+=20;showSelection();});
  const prev=button("Fuentes anteriores",()=>{offset=Math.max(0,offset-20);showSelection();});
  const prepare=button("Revisar selección",()=>{
   try{review=prepareReadingBibliographyExport({bibliography,documents,selections:[...selected.values()]});showReview();}
   catch{feedback.textContent="No se pudo preparar la revisión. Compruebe las fuentes seleccionadas.";}
  },"primary");
  function refresh(){count.textContent=selected.size+" fuentes seleccionadas · "+items.length+" disponibles";prepare.update({disabled:!selected.size});}
  body.append(E("p",{text:"Elija las fuentes por procedencia. No se presupone la edición consultada."}),count);
  for(const item of items.slice(offset,offset+20)){
   const id=key(item.selection),label="Seleccionar · "+origins[item.selection.origin]+" · "+item.title;
   body.append(checkbox(label,selected.has(id),(checked,input)=>{
    if(checked&&selected.size>=500){input.checked=false;feedback.textContent="Máximo 500 fuentes por revisión.";return;}
    if(checked)selected.set(id,item.selection);else selected.delete(id);
    refresh();
   }));
  }
  prev.update({disabled:offset===0});next.update({disabled:offset+20>=items.length});
  if(items.length>20)body.append(E("div",{className:"if-ws-reading-actions",children:[prev.element,next.element]}));
  body.append(prepare.element);refresh();
 }
 function confirmCurrent(){
  return confirmReadingBibliographyExport({bibliography,documents,review,decisions:[...decisions.values()],confirmed:true});
 }
 function showReview(){
  clearStage();decisions.clear();
  const confirm=button("Confirmar bibliografía",()=>{
   try{const confirmed=confirmCurrent();showResult(confirmed);}
   catch{feedback.textContent="La revisión cambió o no está completa. Vuelva a seleccionar las fuentes.";}
  },"primary");
  const back=button("Cambiar selección",showSelection,"ghost");
  function refresh(){
   const chosen=[...decisions.values()];
   confirm.update({disabled:chosen.length!==review.entries.length||!chosen.some(d=>d.include)||review.entries.some(e=>{const d=decisions.get(e.key);return !d||d.include&&(e.reference===null||e.warnings.length&&!d.acknowledgeWarnings);})});
  }
  body.append(E("p",{text:"Decida incluir o excluir cada referencia. Las incompletas deben excluirse expresamente."}));
  for(const entry of review.entries){
   const label=origins[entry.selection.origin]+" · "+entry.title;
   const article=E("article",{className:"if-ws-reading-export-item",attrs:{"aria-label":label},children:[E("h3",{text:label}),E("p",{text:entry.reference??"Referencia incompleta"})]});
   for(const warning of entry.warnings)article.append(E("p",{className:"if-ws-kicker",text:warning}));
   const select=E("select",{className:"if-ui-input",attrs:{"aria-label":"Decisión"},children:[E("option",{text:"Decidir",attrs:{value:""}}),E("option",{text:"Incluir",attrs:{value:"include",disabled:entry.reference===null}}),E("option",{text:"Excluir",attrs:{value:"exclude"}})]});
   let ack=false;
   function change(){
    if(!select.value)decisions.delete(entry.key);
    else decisions.set(entry.key,{key:entry.key,include:select.value==="include",acknowledgeWarnings:ack});
    refresh();
   }
   stage.listen(select,"change",change);article.append(E("label",{children:[E("span",{text:"Decisión"}),select]}));
   if(entry.warnings.length)article.append(checkbox("He revisado las advertencias",false,checked=>{ack=checked;change();}));
   body.append(article);
  }
  body.append(E("div",{className:"if-ws-reading-actions",children:[back.element,confirm.element]}));refresh();
 }
 function freshResult(){
  try{return confirmCurrent();}
  catch{clearStage();showSelection();feedback.textContent="Las fuentes cambiaron. Prepare una nueva revisión.";return null;}
 }
 function showResult(confirmed){
  clearStage();result=confirmed;
  output=E("textarea",{className:"if-ui-input",attrs:{readonly:true,rows:8,"aria-label":"Bibliografía APA generada"}});
  output.value=result.files[0].content;
  const copy=button("Copiar APA",async()=>{
   const current=freshResult();if(!current)return;
   const token=stage.capture();
   try{
    if(!doc.defaultView.navigator.clipboard?.writeText)throw Error("Clipboard unavailable");
    await doc.defaultView.navigator.clipboard.writeText(current.files[0].content);
    if(stage.isCurrent(token))feedback.textContent="Bibliografía copiada.";
   }catch{if(stage.isCurrent(token)){output.focus();output.select();feedback.textContent="Texto seleccionado. Cópielo con el comando de su dispositivo.";}}
  });
  function download(index){
   const current=freshResult();if(!current)return;
   const file=current.files[index],win=doc.defaultView;
   try{
    let url=urls.get(file.path);
    if(!url){url=win.URL.createObjectURL(new win.Blob([file.content],{type:file.mediaType+";charset=utf-8"}));urls.set(file.path,url);}
    const a=doc.createElement("a");a.href=url;a.download=file.path;a.hidden=true;
    doc.body.append(a);try{a.click();}finally{a.remove();}
   }catch{feedback.textContent="No se pudo iniciar la descarga.";}
  }
  const apa=button("Descargar APA",()=>download(0),"primary"),json=button("Descargar revisión JSON",()=>download(1));
  const rich=button("Descargar APA con formato",()=>download(2)),bib=button("Descargar BibTeX",()=>download(3)),ris=button("Descargar RIS",()=>download(4)),csl=button("Descargar CSL-JSON",()=>download(5));
  const back=button("Nueva revisión",showSelection,"ghost");
  body.append(E("p",{text:result.summary.included+" incluidas · "+result.summary.excluded+" excluidas · "+result.summary.withWarnings+" con advertencias revisadas."}),output,E("div",{className:"if-ws-reading-actions",children:[copy.element,apa.element,rich.element,json.element,bib.element,ris.element,csl.element,back.element]}),E("p",{className:"if-ws-kicker",text:"Los formatos de intercambio contienen referencias incluidas, no el historial de revisión. BibTeX usa campos BibLaTeX en UTF-8; RIS puede omitir traductor y año original. Conserve el JSON de revisión para la procedencia completa."}));
 }
 showSelection();
 return Object.freeze({element,focus(){heading.focus();},destroy(){
  if(closed)return;closed=true;
  try{clearUrls();if(output)output.value="";output=null;review=null;result=null;decisions.clear();selected.clear();}
  finally{try{stage.dispose();}finally{life.dispose();element.replaceChildren();element.remove();}}
 }});
}
