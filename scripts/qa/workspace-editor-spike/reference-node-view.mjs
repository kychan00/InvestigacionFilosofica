import {createElement as el} from "../../../js/shared/dom/elements.js";
import {notebookCitationDetails} from "../../../js/workspace/application/notebook-citation-details.js";
import {createButton} from "../../../js/shared/ui/button.js";
// Reference payload is read from the canonical block, never from DOM or editor attrs.
export function createRichReferenceNodeView({node,model,references,onOpenReference,onConsultBlock,canOpen},doc){
  const E=(tag,props)=>el(tag,props,doc),b=model.get(node.attrs.blockId);
  const dom=E("div",{className:"if-ws-reference-card if-ws-rich-atom",attrs:{"aria-label":"Referencia académica"}});
  dom.contentEditable="false";
  let button=null;
  if(!b||b.status!=="active"||b.type!==node.type.name){dom.append(E("p",{text:"Referencia no disponible."}));}
  else if(b.type==="citationRef"&&b.typeVersion===2){
    dom.append(E("strong",{text:"Cita académica histórica"}),E("p",{className:"if-ws-rich-citation",text:b.payload.literal}));
    const details=notebookCitationDetails(b.payload);
    for(const {label,value} of onConsultBlock?details.filter(d=>["Obra registrada","Edición consultada","Localizador"].includes(d.label)):details)dom.append(E("small",{text:label+": "+value}));
    if(onConsultBlock){
      button=createButton({label:"Consultar evidencia histórica",variant:"ghost",onPress:()=>{if(canOpen())onConsultBlock(b.id,button.element);}},doc);
      dom.append(button.element);
    }
    dom.append(E("small",{text:"Captura local; escritura remota no habilitada."}));
  }
  else{
    const resolved=references?.describe(b);
    const title=b.type==="citationRef"?b.payload.edition.title:resolved?.title??"Referencia no disponible";
    dom.append(E("strong",{text:title}),E("small",{text:b.type==="pageRef"?"Página local":"Registro ficticio de laboratorio"}));
    if(b.type==="citationRef"){
      const p=b.payload;
      dom.append(E("p",{className:"if-ws-rich-citation",text:p.literal}),E("small",{text:[p.edition.author,p.locator.kind+": "+p.locator.value].filter(Boolean).join(" · ")}));
    }
    if(onConsultBlock&&b.typeVersion===1){
      button=createButton({label:b.type==="pageRef"?"Consultar página vinculada":b.type==="noteRef"?"Consultar nota vinculada":"Consultar origen",variant:"ghost",onPress:()=>{if(canOpen())onConsultBlock(b.id,button.element);}},doc);
      dom.append(button.element);
      if(!resolved?.available)dom.append(E("small",{text:"Origen no disponible; vínculo conservado."}));
    }else if(resolved?.available&&onOpenReference){
      button=createButton({label:b.type==="pageRef"?"Abrir página vinculada":"Consultar origen",variant:"ghost",onPress:()=>{if(canOpen())onOpenReference(resolved.ref,button.element);}},doc);
      dom.append(button.element);
    }else dom.append(E("small",{text:"Origen no disponible; vínculo conservado."}));
  }
  return {dom,stopEvent:event=>!!button&&button.element.contains(event.target),ignoreMutation:()=>true,update:()=>false,destroy(){button?.destroy();}};
}
