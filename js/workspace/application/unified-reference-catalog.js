import {validateScope,validatePayload,validBlockId} from "../domain/block-schema.js";
import {authorizedNotebookIdentity,currentAuthorizedNotebookProjection} from "./notebook-authorized-surfaces.js";
import {prepareNotebookCitation} from "./notebook-citation-capture.js";
import {equalRepositoryPayload as equal,repositoryFail as fail} from "./workspace-repository-contract.js";

// Local read-only composition. No Firebase, write authority, or durable index.
// Keys are typed, and results never serve as authority to insert a capture.
export const UNIFIED_REFERENCE_CATEGORIES=Object.freeze(["all","pages","works","notes","citations"]);
const MAX_QUERY=240,MAX_RESULTS=100;
const normalize=v=>String(v??"").normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("es");
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const frozen=value=>Object.freeze(value);
const authorText=authors=>Array.isArray(authors)?authors.map(a=>typeof a?.name==="string"?a.name:"").join(" "):typeof authors==="string"?authors:"";
const excerpt=text=>text.length>240?text.slice(0,239).replace(/[\uD800-\uDBFF]$/u,"")+"…":text;
export function createUnifiedReferenceCatalog(options){return buildCatalog(options,null);}
// Separate read-only entry point; never grants a local insertion capability.
export function createAuthorizedNotebookCatalog({uid,scope,pageId,pages,session}){
 const identity=authorizedNotebookIdentity({uid,scope,session});
 return buildCatalog({uid,scope,pageId,pages,readProjection:()=>currentAuthorizedNotebookProjection(session,identity)},identity);
}
function buildCatalog({uid,scope,pageId,pages,readProjection},authorized){
 const owner=frozen({...validateScope(scope)});
 if(typeof uid!=="string"||!uid.trim()||!validBlockId(pageId)||!pages||typeof readProjection!=="function")fail("INVALID","Contexto de referencias inválido.");
 const identity=authorized??frozen({uid,scope:owner,synthetic:true});
 function read(){
  const projection=readProjection();
  if(!projection||!equal(projection.identity,identity))fail("CONFLICT","La cuenta o el ámbito del catálogo cambió.");
  if(!pages.visible(pageId))fail("NOT_FOUND","La página de investigación no está disponible.");
  return projection;
 }
 function rows(projection,category){
  const result=[];
  const include=c=>category==="all"||category===c;
  function add({key,category,type,title,detail,ref,action,preview="",search=[]}){
   result.push({entry:frozen({key,category,type,title,detail,ref,action:authorized?"inspect":action,preview}),fields:[normalize(title),normalize([detail,preview,...search].join(" "))]});
  }
  if(include("pages")){
   for(const page of pages.snapshot()){
    if(page.id===pageId||!pages.visible(page.id))continue;
    const {ref}=validatePayload("pageRef",1,{ref:{kind:"page",...owner,id:page.id}},owner);
    add({key:"page:"+page.id,category:"pages",type:"pageRef",title:page.title,detail:pages.pathTo(page.id).map(p=>p.title).join(" / "),ref,action:"link"});
   }
  }
  if(include("works")){
   for(const entry of projection.entries("workRef")){
    const ref=entry.payload.ref,item=projection.resolve(ref);
    if(!item)continue;
    add({key:ref.kind+":"+ref.id,category:"works",type:"workRef",title:entry.title,detail:entry.detail,ref,action:"link",search:[authorText(item.authors),item.year]});
   }
  }
  if(include("notes")||include("citations")){
   for(const entry of projection.entries("noteRef")){
    const ref=entry.payload.ref,note=projection.resolve(ref);
    if(!note)continue;
    const search=[note.body,note.source.title,authorText(note.source.metadata?.authors),note.locator.value,
      note.edition?.label,note.edition?.translator,note.edition?.year,note.bibliography?.title,note.bibliography?.authors];
    if(include("notes"))add({key:"note:"+ref.id,category:"notes",type:"noteRef",title:entry.title,detail:"Nota vinculada · "+note.source.title,ref,action:"link",preview:excerpt(note.body),search});
    if(include("citations")&&note.type==="quote"){
     const evidence=projection.citationEvidence(ref);
     if(evidence)add({key:"capture:"+ref.id,category:"citations",type:"citationRef",title:entry.title,
      detail:(authorized?"Fragmento actual · captura no habilitada · ":"Cita histórica · ")+note.locator.value+(evidence.sourceAvailable?"":" · Obra no disponible"),
      ref,action:"reviewCitation",preview:excerpt(note.body),search});
    }
   }
  }
  const seen=new Set();
  for(const {entry} of result){
   if(seen.has(entry.key))fail("INVALID","Identidad de referencia ambigua.");
   seen.add(entry.key);
  }
  return result;
 }
 function search({query="",category="all",offset=0,limit=50}={}){
  if(typeof query!=="string"||query.length>MAX_QUERY||!UNIFIED_REFERENCE_CATEGORIES.includes(category)||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>MAX_RESULTS)fail("INVALID","Consulta de referencias inválida.");
  const terms=normalize(query.trim()).split(/\s+/u).filter(Boolean),projection=read(),matches=[];
  for(const row of rows(projection,category)){
   const [title,details]=row.fields;
   if(!terms.every(t=>title.includes(t)||details.includes(t)))continue;
   const score=terms.reduce((n,t)=>n+(title.includes(t)?2:1),0);
   matches.push({...row,score});
  }
  matches.sort((a,b)=>b.score-a.score||cmp(a.fields[0],b.fields[0])||cmp(a.entry.key,b.entry.key));
  const entries=frozen(matches.slice(offset,offset+limit).map(r=>r.entry));
  return frozen({identity,entries,total:matches.length,offset,nextOffset:offset+entries.length<matches.length?offset+entries.length:null,issues:projection.issues()});
 }
 // Re-read the current projection and page tree on deliberate selection.
 // A review is not a block descriptor; confirmation still re-reads evidence.
 function select(key){
  if(typeof key!=="string"||key.length>150)fail("INVALID","Identidad de referencia inválida.");
  const category={page:"pages",workLibrary:"works",workProject:"works",note:"notes",capture:"citations"}[key.split(":")[0]];
  if(!UNIFIED_REFERENCE_CATEGORIES.includes(category))fail("NOT_FOUND","Referencia no disponible.");
  const projection=read(),row=rows(projection,category).find(r=>r.entry.key===key);
  if(!row)fail("NOT_FOUND","Referencia no disponible.");
  const entry=row.entry;
  if(authorized)return frozen({action:"inspect",identity,entry});
  if(entry.action==="reviewCitation")return frozen({action:entry.action,identity,entry,review:prepareNotebookCitation({projection,noteRef:entry.ref})});
  return frozen({action:"link",identity,entry,type:entry.type,payload:validatePayload(entry.type,1,{ref:entry.ref},owner)});
 }
 return frozen({identity,pageId,search,select});
}
