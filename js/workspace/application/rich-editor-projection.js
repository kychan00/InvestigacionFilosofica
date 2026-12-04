import {isKnownBlock,validatePayload,validBlockId} from "../domain/block-schema.js";
const atomic=new Set(["pageRef","workRef","noteRef","citationRef"]);
const inlineTypes=new Set(["paragraph","heading","quoteText","todo"]);
const marks=["bold","italic","underline","strike","code","link","subscript","superscript"];
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function fail(message="Proyección enriquecida no compatible."){throw new Error(message);}
function shape(obj,keys,optional=[]){
  if(!obj||typeof obj!=="object"||Array.isArray(obj)||keys.some(k=>!Object.hasOwn(obj,k))||Object.keys(obj).some(k=>!keys.includes(k)&&!optional.includes(k)))fail();
}
function normalizeContent(content){
  const out=[];
  for(const s of content){
    if(!s.text)continue;
    const m=(s.marks??[]).map(m=>m.type==="link"?{type:m.type,href:m.href}:{type:m.type}).sort((a,b)=>marks.indexOf(a.type)-marks.indexOf(b.type));
    const last=out.at(-1);
    if(last&&equal(last.marks??[],m))last.text+=s.text;
    else out.push({text:s.text,...(m.length?{marks:m}:{})});
  }
  return out;
}
function encodeText(content){return normalizeContent(content).map(s=>({type:"text",text:s.text,...(s.marks?{marks:s.marks.map(m=>m.type==="link"?{type:m.type,attrs:{href:m.href}}:{type:m.type})}:{})}));}
function decodeText(nodes){
  if(!Array.isArray(nodes))fail();
  return normalizeContent(nodes.map(n=>{
    shape(n,["type","text"],["marks"]);if(n.type!=="text"||typeof n.text!=="string"||!n.text)fail();
    const raw=n.marks??[];if(!Array.isArray(raw))fail();
    const decoded=raw.map(m=>{shape(m,["type"],["attrs"]);if(!marks.includes(m.type))fail();
      if(m.type==="link"){shape(m.attrs,["href"]);return {type:"link",href:m.attrs.href};}
      if(m.attrs!==undefined)shape(m.attrs,[]);return {type:m.type};
    });
    if(new Set(decoded.map(m=>m.type)).size!==decoded.length)fail();
    return {text:n.text,...(decoded.length?{marks:decoded}:{})};
  }));
}
const contentOf=n=>n.content??[];
function encodeItems(items){return items.map(i=>({type:"listItem",content:[{type:"itemText",content:encodeText(i.content)},...(i.children?.length?[{type:"nestedList",content:encodeItems(i.children)}]:[])]}));}
function decodeItems(nodes,depth=1){
  if(!Array.isArray(nodes)||depth>4)fail();
  return nodes.map(n=>{
    shape(n,["type","content"]);if(n.type!=="listItem"||!Array.isArray(n.content)||n.content.length<1||n.content.length>2)fail();
    const [first,child]=n.content;shape(first,["type"],["content"]);if(first.type!=="itemText")fail();
    if(child){shape(child,["type"],["content"]);if(child.type!=="nestedList")fail();}
    return {content:decodeText(contentOf(first)),...(child?{children:decodeItems(contentOf(child),depth+1)}:{})};
  });
}
export function projectRichBlock(block,scope){
  if(!isKnownBlock(block)||!validBlockId(block.id)||block.status!=="active")fail("Bloque no editable en el spike.");
  return encodeCanonicalBlock(block,validatePayload(block.type,block.typeVersion,block.payload,scope));
}
// Internal fast path only for immutable records returned by canonical model.
function encodeCanonicalBlock(block,p){
  const attrs={blockId:block.id};
  if(block.type==="paragraph")attrs.semanticRole=p.semanticRole??null;
  if(block.type==="heading")attrs.level=p.level;
  if(block.type==="quoteText")attrs.attribution=p.attribution??null;
  if(block.type==="todo")attrs.checked=p.checked;
  if(block.type==="list")attrs.kind=p.kind;
  return {type:block.type,attrs,...(inlineTypes.has(block.type)?{content:encodeText(p.content)}:block.type==="list"?{content:encodeItems(p.items)}:{})};
}
export function projectRichDocument(model){
  if(model.readOnly)fail("Versión desconocida; conservar documento de solo lectura.");
  return {type:"doc",content:model.active().map(b=>encodeCanonicalBlock(b,b.payload))};
}
// Spike only: same IDs, order and types. Never infer deletions, new IDs or conversions.
// Return proposals, not mutations. Atomic evidence comes only from canonical records.
function readRichDocument(json,model){
  if(model.readOnly)fail();shape(json,["type"],["content"]);if(json.type!=="doc")fail();
  const original=model.active(),nodes=contentOf(json);
  if(!Array.isArray(nodes)||nodes.length!==original.length)fail("Cambio estructural no admitido por este spike.");
  return nodes.map((node,i)=>{
    const b=original[i];shape(node,["type","attrs"],["content"]);
    if(node.type!==b.type||node.attrs?.blockId!==b.id)fail("Identidad, orden o tipo modificado.");
    const expected=encodeCanonicalBlock(b,b.payload);
    shape(node.attrs,Object.keys(expected.attrs));
    if(b.type==="paragraph"&&node.attrs.semanticRole!==expected.attrs.semanticRole||b.type==="quoteText"&&node.attrs.attribution!==expected.attrs.attribution)fail("Los metadatos académicos requieren un comando explícito.");
    // Exact node match (including omitted empty content) is already canonical.
    // Never use raw candidate payloads as trusted records.
    const sameEmpty=Array.isArray(contentOf(node))&&contentOf(node).length===0&&Array.isArray(expected.content)&&expected.content.length===0&&equal(node.attrs,expected.attrs);
    if(equal(node,expected)||sameEmpty)return Object.freeze({id:b.id,revision:b.revision,payload:b.payload});
    let payload;
    if(atomic.has(b.type)||b.type==="divider"){
      if(!Array.isArray(contentOf(node))||contentOf(node).length)fail("Nodo atómico alterado.");
      payload=b.payload;
    }else{
      const a=node.attrs;
      if(b.type==="list")payload={kind:a.kind,items:decodeItems(contentOf(node))};
      else{
        payload={content:decodeText(contentOf(node))};
        if(b.type==="paragraph"&&a.semanticRole!==null)payload.semanticRole=a.semanticRole;
        if(b.type==="heading")payload.level=a.level;
        if(b.type==="quoteText"&&a.attribution!==null)payload.attribution=a.attribution;
        if(b.type==="todo")payload.checked=a.checked;
      }
      payload=validatePayload(b.type,1,payload,model.scope);
      // Preserve exact canonical segmentation, optional empty arrays and mark order when unchanged.
      if(equal(encodeCanonicalBlock(b,payload),expected))payload=b.payload;
    }
    return Object.freeze({id:b.id,revision:b.revision,payload});
  });
}

// Bound to the original document instance and revisions. A stale engine projection
// must never be decoded against newer canonical data, even as a mere proposal.
export function createRichProjection(model){
  const json=projectRichDocument(model),baseline=model.active().map(b=>({id:b.id,revision:b.revision})),structureRevision=model.structureRevision;
  return Object.freeze({json,structureRevision,read(candidate){
    if(model.structureRevision!==structureRevision||!equal(model.active().map(b=>({id:b.id,revision:b.revision})),baseline))fail("Proyección obsoleta; vuelva a abrir el documento canónico.");
    return readRichDocument(candidate,model);
  }});
}
