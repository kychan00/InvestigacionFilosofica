import {createElement as el} from "../../shared/dom/elements.js";

// PresentationHost owns the mode controls; this renderer has no overlays,
// network, mutation handlers, HTML injection or second editor instance.
export function createNotebookConsultationView(item,doc=globalThis.document){
 if(!item||item.readOnly!==true||item.synthetic!==true||!Array.isArray(item.details)||!Array.isArray(item.notices)||typeof item.body!=="string")throw new TypeError("Consulta local de solo lectura requerida.");
 const E=(tag,props)=>el(tag,props,doc);
 const article=E("article",{className:"if-ws-reading if-ws-notebook-consultation",attrs:{"aria-label":"Contenido de consulta"}});
 article.append(E("p",{className:"if-ws-kicker",text:item.status}));
 if(item.body!=="")article.append(E(item.kind==="historicalCitation"||item.kind==="legacyCitation"?"blockquote":"p",{className:"if-ws-notebook-consultation-body",text:item.body}));
 if(item.details.length){
  const list=E("dl",{className:"if-ws-notebook-consultation-details"});
  for(const {label,value} of item.details)list.append(E("dt",{text:label}),E("dd",{text:value}));
  article.append(list);
 }
 for(const notice of item.notices)article.append(E("p",{className:"if-ws-kicker",text:notice}));
 article.append(E("p",{className:"if-ws-kicker",text:"Datos ficticios · solo lectura"}));
 return article;
}
