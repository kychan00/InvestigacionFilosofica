import {validatePayload} from "./block-schema.js";
// Work on a private copy and validate the complete result.
export function editList(payload,intent,scope){
  const p=JSON.parse(JSON.stringify(validatePayload("list",1,payload,scope))),path=intent.path;
  if(!Array.isArray(path)||!path.length||path.length>4||path.some(i=>!Number.isSafeInteger(i)||i<0))throw new Error("Seleccione un elemento de lista.");
  function siblingsAt(parent){let items=p.items;for(const i of parent){if(!items[i]?.children)throw new Error("Elemento no disponible.");items=items[i].children;}return items;}
  const parent=path.slice(0,-1),index=path.at(-1),siblings=siblingsAt(parent),item=siblings[index];
  if(!item)throw new Error("Elemento no disponible.");
  let selection={path:[...path],offset:0};
  switch(intent.action){
    case "split":{
      const offset=intent.offset,full=item.content.map(s=>s.text).join("");
      if(!Number.isSafeInteger(offset)||offset<0||offset>full.length||offset>0&&offset<full.length&&/[\uD800-\uDBFF]/.test(full[offset-1])&&/[\uDC00-\uDFFF]/.test(full[offset]))throw new Error("Posición Unicode inválida.");
      const left=[],right=[];let remaining=offset;
      for(const s of item.content){const n=Math.min(remaining,s.text.length);if(n)left.push({...s,text:s.text.slice(0,n)});if(n<s.text.length)right.push({...s,text:s.text.slice(n)});remaining-=n;}
      siblings.splice(index,1,{content:left},{...item,content:right});selection.path=[...parent,index+1];break;
    }
    case "indent":{
      if(index===0||path.length===4)throw new Error("No se puede aumentar la sangría en esta posición.");
      const previous=siblings[index-1];previous.children??=[];
      selection.path=[...parent,index-1,previous.children.length];previous.children.push(item);siblings.splice(index,1);break;
    }
    case "outdent":{
      if(!parent.length||index!==siblings.length-1)throw new Error("Solo el último elemento de una sublista puede reducir sangría sin alterar el orden.");
      const outer=siblingsAt(parent.slice(0,-1)),ownerIndex=parent.at(-1);
      siblings.splice(index,1);if(!siblings.length)delete outer[ownerIndex].children;
      outer.splice(ownerIndex+1,0,item);selection.path=[...parent.slice(0,-1),ownerIndex+1];break;
    }
    case "joinPrevious":{
      if(index===0||siblings[index-1].children?.length)throw new Error("Unión no compatible; conserve el orden de los subelementos.");
      const prev=siblings[index-1];selection={path:[...parent,index-1],offset:prev.content.map(s=>s.text).join("").length};
      prev.content.push(...item.content);if(item.children!==undefined)prev.children=item.children;siblings.splice(index,1);break;
    }
    default:throw new Error("Operación de lista no disponible.");
  }
  return {payload:validatePayload("list",1,p,scope),selection};
}
