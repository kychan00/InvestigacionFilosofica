import { createElement as el } from "../../shared/dom/elements.js";
import { isKnownBlock, isNotebookCitationBlock } from "../domain/block-schema.js";
import {notebookCitationDetails} from "../application/notebook-citation-details.js";
// Non-editable projection. References remain unresolved until academic adapters arrive.
export function createBlockPreview(model,doc=globalThis.document){
  const E=(tag,props)=>el(tag,props,doc);
  const root=E("section",{className:"if-ws-block-preview",attrs:{"aria-label":"Contenido de página"}});
  const rich=c=>c.map(s=>{
    let node=doc.createTextNode(s.text);
    for(const m of s.marks??[])node=E("span",{className:"if-ws-mark-"+m.type,children:[node],...(m.type==="link"?{attrs:{title:m.href}}:{})});
    return node;
  });
  function list(items,kind){
    return E(kind==="ordered"?"ol":"ul",{children:items.map(i=>E("li",{children:[...rich(i.content),...(i.children?.length?[list(i.children,kind)]:[])]}))});
  }
  if(model.readOnly)root.appendChild(E("p",{text:"Versión de bloque no compatible. Contenido conservado en modo de solo lectura."}));
  for(const b of model.active()){
    const p=b.payload;
    if(isNotebookCitationBlock(b)){
      root.appendChild(E("div",{className:"if-ws-block-quote",children:[
        E("small",{text:"Captura histórica · solo lectura"}),
        E("p",{text:p.literal}),
        E("dl",{children:notebookCitationDetails(p).flatMap(({label,value})=>[E("dt",{text:label}),E("dd",{text:value})])})
      ]}));continue;
    }
    if(!isKnownBlock(b)){root.appendChild(E("p",{text:"Bloque no compatible · "+b.type}));continue;}
    let node;
    switch(b.type){
      case "paragraph":node=E("p",{children:rich(p.content)});break;
      case "heading":node=E("h"+Math.min(p.level+1,4),{children:rich(p.content)});break;
      case "list":node=list(p.items,p.kind);break;
      case "quoteText":node=E("div",{className:"if-ws-block-quote",children:[E("p",{children:rich(p.content)}),E("small",{text:p.attribution||"Cita informal · sin verificación de fuente"})]});break;
      case "divider":node=E("hr",{});break;
      case "todo":node=E("p",{children:[p.checked?"☑ ":"☐ ",...rich(p.content)]});break;
      case "citationRef":node=E("div",{className:"if-ws-block-quote",children:[E("p",{text:p.literal}),E("small",{text:[p.edition.author,p.edition.title,p.locator.kind+": "+p.locator.value].filter(Boolean).join(" · ")})]});break;
      default:node=E("p",{text:"Referencia vinculada · resolución pendiente"});break;
    }
    root.appendChild(node);
  }
  if(!model.active().length)root.appendChild(E("p",{className:"if-ws-kicker",text:"Página libre, sin contenido inicial."}));
  return root;
}
