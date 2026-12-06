import {createElement as el} from "../../../js/shared/dom/elements.js";
import {notebookCitationDetails} from "../../../js/workspace/application/notebook-citation-details.js";
import {createButton} from "../../../js/shared/ui/button.js";
// Reference payload is read from the canonical block, never from DOM or editor attrs.
export function createRichReferenceNodeView({node,model,references,onOpenReference,canOpen},doc){
  const E=(tag,props)=>el(tag,props,doc),b=model.get(node.attrs.blockId);
  const dom=E("div",{className:"if-ws-reference-card if-ws-rich-atom",attrs:{"aria-label":"Referencia académica"}});
  dom.contentEditable="false";
  let button=null;
  if(!b||b.status!=="active"||b.type!==node.type.name){dom.append(E("p",{text:"Referencia no disponible."}));}
  else if(b.type==="citationRef"&&b.typeVersion===2){
    dom.append(E("strong",{text:"Cita académica histórica"}),E("p",{className:"if-ws-rich-citation",text:b.payload.literal}));
    for(const {label,value} of notebookCitationDetails(b.payload))dom.append(E("small",{text:label+": "+value}));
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
    if(resolved?.available&&onOpenReference){
      button=createButton({label:b.type==="pageRef"?"Abrir página vinculada":"Consultar origen",variant:"ghost",onPress:()=>{if(canOpen())onOpenReference(resolved.ref,button.element);}},doc);
      dom.append(button.element);
    }else dom.append(E("small",{text:"Origen no disponible; vínculo conservado."}));
  }
  return {dom,stopEvent:event=>!!button&&button.element.contains(event.target),ignoreMutation:()=>true,update:()=>false,destroy(){button?.destroy();}};
}
