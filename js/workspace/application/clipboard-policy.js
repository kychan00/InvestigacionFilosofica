import {notebookCitationDetails} from "./notebook-citation-details.js";
import {validatePayload} from "../domain/block-schema.js";
const limit=256*1024;
const byteLength=s=>new TextEncoder().encode(s).length;
const scope={scopeKind:"personal"};
const normalized=s=>s.replace(/\r\n?/g,"\n");
const tags={B:"bold",STRONG:"bold",I:"italic",EM:"italic",U:"underline",S:"strike",STRIKE:"strike",DEL:"strike",CODE:"code",SUB:"subscript",SUP:"superscript",A:"link"};
const containers=new Set(["SPAN","DIV","P","H1","H2","H3","H4","H5","H6","BLOCKQUOTE","PRE"]);
const blockTags=new Set([...containers].filter(t=>t!=="SPAN"));
function checked(segments){return validatePayload("paragraph",1,{content:segments},scope).content;}
function textOnly(text,reason){
  return {segments:checked(text?[{text}]:[]),mode:"plain",reason};
}
// Parser receives only detached inert template content. No nodes are adopted,
// no attributes other than href read, no CSS interpreted, no URL fetched.
export function readClipboard({plain="",html="",forcePlain=false},doc){
  if(typeof plain!=="string"||typeof html!=="string")throw new TypeError("Portapapeles inválido.");
  if(byteLength(plain)>limit||byteLength(html)>limit)throw new Error("El fragmento supera el límite del portapapeles. Péguelo por partes.");
  const text=normalized(plain);
  if(forcePlain||!html)return textOnly(text,forcePlain?"Texto sin formato solicitado.":"Texto plano.");
  if(!text)return {segments:[],mode:"none",reason:"No hay texto plano verificable; copie el fragmento como texto."};
  let template;
  try{
    template=doc.createElement("template");
    template.innerHTML=html;
    const result=[];let visited=0,unsupported=false;
    function append(value,marks){
      if(!value)return;
      const last=result.at(-1);
      if(last&&JSON.stringify(last.marks??[])===JSON.stringify(marks))last.text+=value;
      else result.push({text:value,...(marks.length?{marks}: {})});
    }
    function walk(node,marks,depth){
      if(++visited>10000||depth>40)throw new Error("Fragmento demasiado complejo.");
      if(node.nodeType===3){append(normalized(node.nodeValue??""),marks);return;}
      if(node.nodeType===8)return;
      if(node.nodeType!==1){unsupported=true;return;}
      const tag=node.tagName.toUpperCase();
      if(tag==="BR"){append("\n",marks);return;}
      if(!Object.hasOwn(tags,tag)&&!containers.has(tag)){unsupported=true;return;}
      const type=tags[tag];let next=marks;
      if(type){
        let mark={type};
        if(type==="link"){
          const href=node.getAttribute("href");
          try{checked([{text:"x",marks:[{type,href}]}]);mark={type,href};}
          catch{mark=null;}
        }
        if(mark)next=[...marks.filter(m=>m.type!==type&&!(type==="subscript"&&m.type==="superscript")&&!(type==="superscript"&&m.type==="subscript")),mark];
      }
      if(blockTags.has(tag)&&result.length&&!result.at(-1).text.endsWith("\n"))append("\n",[]);
      for(const child of node.childNodes)walk(child,next,depth+1);
    }
    for(const child of template.content.childNodes)walk(child,[],0);
    if(unsupported||result.map(s=>s.text).join("")!==text)return textOnly(text,"Formato no compatible; se conservó el texto plano.");
    return {segments:checked(result),mode:"rich",reason:"Formato compatible conservado."};
  }catch{return textOnly(text,"Formato no compatible; se conservó el texto plano.");}
  finally{if(template)template.content.replaceChildren();}
}

// Export canonical evidence as ordinary plain text. No scope IDs or reference payload.
export function clipboardReferenceText(block,resolved){
  if(!block||block.status!=="active")return "Referencia no disponible";
  if(block.type==="citationRef"){
    const p=block.payload;
    if(block.typeVersion===2)return [p.literal,...notebookCitationDetails(p).filter(({label})=>label!=="Nota de origen").map(({label,value})=>label+": "+value)].join("\n");
    const e=p.edition;
    return [p.literal,[e.author,e.title,e.year,p.locator.kind+": "+p.locator.value].filter(Boolean).join(" · ")].join("\n");
  }
  if(["pageRef","workRef","noteRef"].includes(block.type))return resolved?.available&&resolved.title?resolved.title:"Referencia no disponible";
  return block.type==="divider"?"—":"";
}
