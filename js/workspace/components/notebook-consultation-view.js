import {createElement as el} from "../../shared/dom/elements.js";

// PresentationHost owns the mode controls; this renderer has no overlays,
// network, mutation handlers, HTML injection or second editor instance.
export function createNotebookConsultationView(item,doc=globalThis.document){return createView(item,true,doc);}
export function createAuthorizedNotebookConsultationView(item,doc=globalThis.document){return createView(item,false,doc);}
function createView(item,synthetic,doc){
 if(!item||item.readOnly!==true||item.synthetic!==synthetic||!Array.isArray(item.details)||!Array.isArray(item.notices)||typeof item.body!=="string")throw new TypeError("Consulta local de solo lectura requerida.");
 const article=el("article",{className:"if-ws-reading if-ws-notebook-consultation",attrs:{"aria-label":"Contenido de consulta"}},doc);
 render(article,item,synthetic);return article;
}
// Retain the article itself across refreshes and presentation transitions.
// No user data remains in detached children after clearing the view.
export function updateNotebookConsultationView(article,item){return render(article,item,true);}
export function updateAuthorizedNotebookConsultationView(article,item){return render(article,item,false);}
function render(article,item,synthetic){
 if(!article||!item||item.readOnly!==true||item.synthetic!==synthetic||!Array.isArray(item.details)||!Array.isArray(item.notices)||typeof item.body!=="string")throw new TypeError("Consulta local de solo lectura requerida.");
 const E=(tag,props)=>el(tag,props,article.ownerDocument);
 article.replaceChildren(E("h3",{text:item.title}),E("p",{className:"if-ws-kicker",text:item.status}));
 if(item.body!=="")article.append(E(item.kind==="historicalCitation"||item.kind==="legacyCitation"?"blockquote":"p",{className:"if-ws-notebook-consultation-body",text:item.body}));
 if(item.details.length){
  const list=E("dl",{className:"if-ws-notebook-consultation-details"});
  for(const {label,value} of item.details)list.append(E("dt",{text:label}),E("dd",{text:value}));
  article.append(list);
 }
 for(const notice of item.notices)article.append(E("p",{className:"if-ws-kicker",text:notice}));
 article.append(E("p",{className:"if-ws-kicker",text:synthetic?"Datos ficticios · solo lectura":"Emulador QA · solo lectura"}));
 return article;
}
