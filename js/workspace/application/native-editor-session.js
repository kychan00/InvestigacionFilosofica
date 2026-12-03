// Local-only adapter. Canonical records remain owned by block-document.
const sessions=new WeakMap();
const text=content=>content.map(s=>s.text).join("");
const plain=content=>content.every(s=>!s.marks?.length&&!s.text.includes("\r"));
export function editableText(block){
  if(!block||block.typeVersion!==1)return null;
  const p=block.payload;
  if(["paragraph","heading","quoteText","todo"].includes(block.type)&&plain(p.content))return text(p.content);
  if(block.type==="list"&&p.items.every(i=>!i.children?.length&&plain(i.content)&&!text(i.content).includes("\n")))return p.items.map(i=>text(i.content)).join("\n");
  return null;
}
export function createNativeEditorSession(model){
  if(sessions.has(model))return sessions.get(model);
  const drafts=new Map(),undo=[],redo=[];
  const segments=value=>value?[{text:value}]:[];
  function writable(id){
    const b=model.get(id);
    if(model.readOnly||!b||b.status!=="active"||editableText(b)===null)throw new Error("Este bloque no admite edición de texto plano.");
    return b;
  }
  function remember(id,before,after){
    undo.push({id,before,after});if(undo.length>50)undo.shift();redo.length=0;
  }
  function stage(id,value){
    writable(id);if(typeof value!=="string")throw new TypeError("Texto inválido.");
    drafts.set(id,value);
  }
  function commit(id){
    const b=writable(id);
    if(!drafts.has(id))return false;
    const value=drafts.get(id);
    if(value===editableText(b)){drafts.delete(id);return false;}
    const payload=b.type==="list"?{...b.payload,items:value.split("\n").map(line=>({content:segments(line)}))}:{...b.payload,content:segments(value)};
    const updated=model.update(id,payload); // on failure draft remains intact
    drafts.delete(id);remember(id,b.payload,updated.payload);return true;
  }
  function clearDraft(id){drafts.delete(id);}
  function requireClean(){if(drafts.size)throw new Error("Hay texto pendiente de aplicar; corríjalo antes de cambiar los bloques.");}
  function structural(fn){requireClean();const result=fn();undo.length=0;redo.length=0;return result;}
  function history(from,to,key){
    requireClean();const entry=from.at(-1);if(!entry)return null;
    model.update(entry.id,entry[key]);from.pop();to.push(entry);return entry.id;
  }
  const session=Object.freeze({model,stage,commit,clearDraft,structural,
    value:id=>drafts.has(id)?drafts.get(id):editableText(model.get(id)),
    hasDraft:id=>drafts.has(id),get pending(){return drafts.size;},
    get canUndo(){return !drafts.size&&undo.length>0;},get canRedo(){return !drafts.size&&redo.length>0;},
    undo:()=>history(undo,redo,"before"),redo:()=>history(redo,undo,"after")});
  sessions.set(model,session);return session;
}
