import {createAuthorizedNotebookCatalog} from "./unified-reference-catalog.js";
import {authorizedNotebookIdentity,currentAuthorizedNotebookProjection} from "./notebook-authorized-surfaces.js";
import {validBlockId,validatePayload,isNotebookCitationBlock} from "../domain/block-schema.js";
import {notebookCitationDetails} from "./notebook-citation-details.js";
import {equalRepositoryPayload as equal,repositoryFail as fail} from "./workspace-repository-contract.js";

// Read-only consultation on a canonical block, not the editor DOM.
// The only supported authority in this cut is the bound synthetic notebook.
const modes=Object.freeze(["inline","side","modal","full"]);
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const text=v=>typeof v==="string"?v:Number.isSafeInteger(v)?String(v):"";
const authors=v=>Array.isArray(v)?v.map(a=>text(a?.name)).filter(Boolean).join("; "):text(v);
function field(list,label,value){const v=text(value);if(v!=="")list.push({label,value:v});}
function editionFields(list,e){
 for(const [label,key] of [["Edición consultada","label"],["Año consultado","year"],["Año original declarado","originalYear"],["Traductor","translator"],["Editorial consultada","publisher"],["URL consultada","url"]])field(list,label,e?.[key]);
}
function bibliographyFields(list,b){
 for(const [label,key] of [["Título bibliográfico","title"],["Autoría bibliográfica","authors"],["Tipo bibliográfico","kind"],["Revista","journal"],["Volumen","volume"],["Número","issue"],["Páginas de publicación","pages"],["Editorial bibliográfica","publisher"],["Institución","institution"],["Tipo de tesis","thesisType"],["DOI bibliográfico","doi"],["URL bibliográfica","url"]])field(list,label,b?.[key]);
 if(b?.noAuthor===true)field(list,"Autoría APA","Sin autor declarado");
}
export function createNotebookConsultation(options){return buildConsultation(options,null);}
// Only the isolated local document may host this candidate read-only view.
export function createAuthorizedNotebookConsultation({model,uid,pages,session}){
 const identity=authorizedNotebookIdentity({uid,scope:model?.scope,session});
 return buildConsultation({model,uid,pages,readProjection:()=>currentAuthorizedNotebookProjection(session,identity)},identity);
}
function buildConsultation({model,uid,pages,readProjection},authorized){
 const scope=model?.scope,localIdentity=freeze({uid,scope:{...scope},synthetic:true}),identity=authorized??localIdentity;
 if(!validBlockId(model?.pageId)||!model.acceptsLocalNotebookIdentity?.(localIdentity)||!pages||typeof readProjection!=="function")fail("INVALID","Consulta local de cuaderno requerida.");
 function read(){
  const p=readProjection();
  if(!equal(p?.identity,identity))fail("CONFLICT","La cuenta o el ámbito de consulta cambió.");
  if(!pages.visible(model.pageId))fail("NOT_FOUND","La página de investigación no está disponible.");
  return p;
 }
 function describe(blockId){
  const projection=read(),block=model.get(blockId);
  if(!block||block.status!=="active")fail("NOT_FOUND","El bloque de referencia ya no está disponible.");
  const base={id:"consult:"+block.id,blockId:block.id,pageId:model.pageId,readOnly:true,supportedModes:modes,defaultMode:"side",synthetic:!authorized};
  if(isNotebookCitationBlock(block)){
   const p=validatePayload(block.type,block.typeVersion,block.payload,scope);
   const sourceAvailable=!!projection.resolve(p.sourceRef),noteAvailable=!!projection.resolve(p.noteRef);
   return freeze({...base,kind:"historicalCitation",title:"Cita académica histórica",body:p.literal,
    details:notebookCitationDetails(p).filter(d=>d.label!=="Nota de origen"),
    status:"Evidencia histórica; no se sustituye por la nota actual.",
    notices:[...(!sourceAvailable?["La lectura original ya no está disponible."]:[]),...(!noteAvailable?["La nota de origen ya no está disponible."]:[])],
    available:true,sourceAvailable,noteAvailable});
  }
  if(block.typeVersion!==1||!["pageRef","workRef","noteRef","citationRef"].includes(block.type))fail("INVALID","Tipo de consulta no disponible.");
  const p=validatePayload(block.type,1,block.payload,scope);
  if(block.type==="citationRef"){
   const sourceAvailable=!!projection.resolve(p.sourceRef);
   const details=[];for(const [label,key] of [["Título de edición","title"],["Autoría","author"],["Año","year"],["Editorial","publisher"],["Identificador","identifier"]])field(details,label,p.edition[key]);
   field(details,"Localizador",p.locator.kind+": "+p.locator.value);
   return freeze({...base,kind:"legacyCitation",title:"Cita académica V1",body:p.literal,details,available:true,sourceAvailable,
    status:"Captura anterior; se conserva su formato original.",notices:sourceAvailable?[]:["El origen no está disponible en este catálogo."]});
  }
  return describeReference({ref:p.ref,projection,pages,base});
 }
 return Object.freeze({identity,pageId:model.pageId,describe});
}
// Inspect a selected result without inserting or fabricating a canonical block.
export function createAuthorizedNotebookSelectionConsultation({uid,scope,pageId,pages,session}){
 const identity=authorizedNotebookIdentity({uid,scope,session});
 const catalog=createAuthorizedNotebookCatalog({uid,scope,pageId,pages,session});
 return Object.freeze({describe(key){
  const selected=catalog.select(key),projection=currentAuthorizedNotebookProjection(session,identity);
  const base={id:"inspect:"+key,blockId:key,pageId,readOnly:true,supportedModes:modes,defaultMode:"side",synthetic:false};
  const item=describeReference({ref:selected.entry.ref,projection,pages,base});
  if(selected.entry.category==="citations")return freeze({...item,status:"Fragmento actual · captura histórica no habilitada"});
  return item;
 }});
}
function describeReference({ref,projection,pages,base}){
  const item=ref.kind==="page"?(pages.visible(ref.id)?pages.get(ref.id):null):projection.resolve(ref);
  if(!item)return freeze({...base,kind:"unavailable",title:"Referencia no disponible",body:"",details:[],available:false,status:"El vínculo se conserva.",notices:["El registro no está disponible en este ámbito."]});
  const details=[];let title=item.title?.trim()||item.source?.title,body="",status="",kind="";
  if(ref.kind==="page"){
   kind="page";status="Página vinculada · metadatos locales";field(details,"Ruta",pages.pathTo(ref.id).map(p=>p.title).join(" / "));
  }else if(ref.kind==="note"){
   kind="note";status="Nota viva · contenido actual";body=item.body;
   field(details,"Obra registrada",item.source.title);field(details,"Autoría registrada",authors(item.source.metadata?.authors));
   field(details,"Tipo de nota",item.type);field(details,"Localizador",item.locator.value?item.locator.type+": "+item.locator.value:"");
   editionFields(details,item.edition);bibliographyFields(details,item.bibliography);
   field(details,"Revisión de nota",item.revision??"No registrada");
  }else{
   kind="work";status=ref.kind==="workLibrary"?"Obra de biblioteca privada":"Lectura del proyecto";
   field(details,"Autoría registrada",authors(item.authors));field(details,"Año del registro",item.year);
  }
  return freeze({...base,kind,title,body,details,status,available:true,notices:[]});
}

// Inspect an existing synthetic notebook reference without inserting a block.
export function describeSyntheticNotebookReference({projection,ref}){
 if(projection?.identity?.synthetic!==true||!["note","workProject","workLibrary"].includes(ref?.kind))fail("READ_ONLY","Referencia sintética requerida.");
 return describeReference({ref,projection,base:{readOnly:true,synthetic:true}});
}
