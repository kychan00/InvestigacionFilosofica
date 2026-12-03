import {validateScope,validatePayload,validBlockId} from "../domain/block-schema.js";
export const REFERENCE_TYPES=Object.freeze(["pageRef","workRef","noteRef","citationRef"]);
export const isReferenceType=type=>REFERENCE_TYPES.includes(type);
const unique=items=>items.length===1?items[0]:null;
const sameRef=(a,b)=>!!a&&!!b&&a.kind===b.kind&&a.id===b.id&&a.scopeKind===b.scopeKind&&a.projectId===b.projectId;
const projectRef=(kind,item)=>({kind,id:item.id,scopeKind:"project",projectId:item.projectId});
// Explicit fixture adapter only. Resolve by typed identity, never by title.
export function createLocalReferenceCatalog({scope,pages,fixture,pageId}){
  const owner=Object.freeze({...validateScope(scope)});
  if(fixture?.synthetic!==true||!Array.isArray(fixture.sources)||!Array.isArray(fixture.notes)||!pages||!validBlockId(pageId))throw new TypeError("Catálogo local sintético requerido.");
  const inProject=item=>owner.scopeKind==="project"&&item.projectId===owner.projectId;
  const inLibrary=item=>item.scopeKind==="library"&&!Object.hasOwn(item,"projectId");
  const sources=()=>fixture.sources.filter(item=>inProject(item)||inLibrary(item));
  const notes=()=>fixture.notes.filter(inProject);
  const sourceRef=item=>inLibrary(item)?{kind:"workLibrary",scopeKind:"library",id:item.id}:projectRef("workProject",item);
  function resolve(ref){
    if(!ref)return null;
    if(ref.kind==="page"){
      const target={kind:"page",...owner,id:ref.id};
      if(!sameRef(target,ref)||!pages.visible(ref.id))return null;
      const page=pages.get(ref.id);
      return {id:page.id,title:page.title,subtitle:"Página de la mesa local",page};
    }
    if(["workLibrary","workProject"].includes(ref.kind))return unique(sources().filter(item=>sameRef(sourceRef(item),ref)));
    if(ref.kind==="note")return unique(notes().filter(item=>sameRef(projectRef("note",item),ref)));
    return null;
  }
  function entries(type){
    const out=[];
    const add=(id,title,payload,detail="")=>{
      if(!validBlockId(id)||typeof title!=="string"||!title.trim())return;
      try{out.push(Object.freeze({id,title,detail,type,payload:validatePayload(type,1,payload,owner)}));}
      catch{/* Reject malformed fixture records; never fill missing evidence. */}
    };
    if(type==="pageRef"){
      for(const p of pages.snapshot())if(p.id!==pageId&&pages.visible(p.id))add(p.id,p.title,{ref:{kind:"page",...owner,id:p.id}},pages.pathTo(p.id).map(a=>a.title).join(" / "));
    }else if(type==="workRef"){
      for(const item of sources())add(item.id,item.title,{ref:sourceRef(item)},"Obra ficticia");
    }else if(type==="noteRef"){
      for(const item of notes())add(item.id,item.title,{ref:projectRef("note",item)},"Nota ficticia");
    }else if(type==="citationRef"){
      for(const note of notes())for(const quote of Array.isArray(note.citations)?note.citations:[]){
        if(!quote||quote.synthetic!==true)continue;
        const source=resolve(quote.sourceRef);
        if(!source||!resolve(projectRef("note",note))||!Number.isSafeInteger(note.revision)||note.revision<1)continue;
        add(quote.id,source.title,{literal:quote.literal,sourceRef:quote.sourceRef,edition:quote.edition,locator:quote.locator,noteRef:projectRef("note",note),noteRevision:note.revision},"Cita ficticia · "+(quote.locator?.value??""));
      }
    }
    // Ambiguous identities cannot be selected.
    return out.filter(item=>out.filter(other=>other.id===item.id).length===1);
  }
  function select(type,id){
    const entry=entries(type).find(item=>item.id===id);
    if(!entry)throw new Error("Referencia no disponible en este ámbito.");
    return entry;
  }
  function describe(block){
    if(!isReferenceType(block.type))return null;
    const ref=block.type==="citationRef"?block.payload.sourceRef:block.payload.ref;
    const item=resolve(ref);
    return {ref,item,title:item?.title??"Referencia no disponible",available:!!item,synthetic:ref.kind!=="page"};
  }
  return Object.freeze({entries,select,resolve,describe});
}
