// Private notebook exports: local, synchronous, no dependencies or network.
import { formatApa } from "./research-citations-apa.js";
import { groupProjectNotes } from "./research-notes-archive.js";

const labels={reflection:"Nota personal",idea:"Idea clave",quote:"Cita textual",contradiction:"Contradicción",question:"Pregunta",connection:"Conexión"};
const str=v=>String(v??"");
const line=v=>str(v).replace(/[\r\n]+/g," ");
const loc=n=>n.locator?.value?({page:/[-–—,]/.test(n.locator.value)?"pp.":"p.",paragraph:"párr.",section:"sección",other:"localizador"}[n.locator.type]||"")+" "+n.locator.value:"";
const edition=n=>[n.edition?.label,n.edition?.year,n.edition?.originalYear?"Original: "+n.edition.originalYear:"",n.edition?.translator,n.edition?.publisher,n.edition?.url].filter(Boolean).join(" · ");
const md=v=>line(v).replace(/[\\\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/g,"\\$&");
function literal(v){
  const text=str(v), fence="~".repeat(Math.max(3,...Array.from(text.matchAll(/~+/g),m=>m[0].length+1)));
  return fence+"text\n"+text+"\n"+fence;
}
export function exportRows({projectTitle,notes,works,collections}){
  const groups=groupProjectNotes(notes,works,collections);
  return groups.flatMap(g=>g.notes.map(n=>{
    const a=formatApa(n),s=n.source||{};
    return {project:projectTitle,collection:g.collection,id:n.id,workId:s.workId,source:s.title,authors:(s.authors||[]).map(x=>x.name).join("; "),year:s.year,doi:s.doi,url:s.url,sourceRecordId:s.sourceRecordId,journal:s.journal,volume:s.volume,issue:s.issue,publicationPages:s.publicationPages,publisher:s.publisher,kind:labels[n.type]||n.type,title:n.title,body:n.body,locator:loc(n),edition:edition(n),tags:(n.tags||[]).join("; "),pinned:n.pinned?"Sí":"No",atlas:n.includeInAtlas!==false?"Sí":"No",citation:n.type==="quote"&&a.citationReady?a.text:"",reference:a.referenceReady?a.reference:"",warnings:a.warnings.join(" · ")};
  }));
}
export function notebookMarkdown(context){
  const rows=exportRows(context),out=["# Cuaderno privado · "+md(context.projectTitle),"","Alcance: "+md(context.scopeLabel)+" · "+rows.length+" anotaciones.","","Las anotaciones se reproducen literalmente en bloques de texto. Las reflexiones no se atribuyen a la fuente.",""];
  let previous;
  for(const r of rows){
    if(previous!==r.workId){out.push("## "+md(r.source||"Fuente sin título"),"",md([r.authors,r.year,r.collection].filter(Boolean).join(" · ")),"");previous=r.workId;}
    out.push("### "+md(r.kind+" · "+(r.title||"Sin título")),"");
    if(r.locator)out.push("Localizador: "+md(r.locator),"");
    if(r.edition)out.push("Edición consultada: "+md(r.edition),"");
    if(r.doi||r.url)out.push("Identificador de origen: "+md([r.doi,r.url].filter(Boolean).join(" · ")),"");
    if(r.tags)out.push("Etiquetas: "+md(r.tags),"");
    out.push(literal(r.body),"");
    if(r.citation)out.push("Cita APA:","",literal(r.citation),"");
    if(r.reference)out.push("Referencia APA:","",literal(r.reference),"");
    if(r.warnings)out.push("Revisión APA: "+md(r.warnings),"");
  }
  return out.join("\n");
}
export function notebookApa(context){
  const rows=exportRows(context),out=["CITAS Y BIBLIOGRAFÍA — "+line(context.projectTitle),"Alcance: "+context.scopeLabel,"Solo citas textuales con datos suficientes. Referencias en texto plano; revisar cursivas y casos especiales.","","CITAS TEXTUALES",""];
  for(const r of rows.filter(r=>r.citation))out.push(r.citation,"");
  out.push("REFERENCIAS BIBLIOGRÁFICAS","",...Array.from(new Set(rows.map(r=>r.reference).filter(Boolean))).sort((a,b)=>a.localeCompare(b,"es")),"","DATOS PENDIENTES DE REVISIÓN","");
  for(const r of rows.filter(r=>r.warnings))out.push([r.source,r.title,r.locator].filter(Boolean).join(" · ")+": "+r.warnings);
  return out.join("\n");
}
const columns=[["project","Proyecto"],["collection","Colección"],["source","Obra"],["authors","Autores"],["year","Año"],["kind","Tipo de nota"],["title","Título de nota"],["body","Contenido literal"],["locator","Localizador"],["edition","Edición consultada"],["tags","Etiquetas"],["pinned","Destacada"],["atlas","Incluida en Atlas"],["citation","Cita APA"],["reference","Referencia APA"],["warnings","Revisión APA"],["doi","DOI original"],["url","URL original"],["journal","Revista"],["volume","Volumen"],["issue","Número"],["publicationPages","Páginas de publicación"],["publisher","Editorial"],["sourceRecordId","ID de registro"],["workId","ID de obra"],["id","ID de nota"]];
// OOXML inline strings never become formulas. Encode XML-disallowed control characters
// and protect literal Office escape sequences. Excel's cell limit is explicit.
function xml(v){
  const s=str(v);
  if(s.length>32767)throw new Error("excel-cell-too-long");
  return s.replace(/_x[0-9a-f]{4}_/gi,m=>"_x005F_"+m.slice(1)).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,c=>"_x"+c.charCodeAt(0).toString(16).padStart(4,"0")+"_").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])).replace(/\r/g,"&#13;");
}
const cell=(v,i,row)=>'<c r="'+String.fromCharCode(65+i)+row+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>';
const declaration='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const main="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const relationships="http://schemas.openxmlformats.org/package/2006/relationships";
const office="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const encoder=new TextEncoder();
function crc32(bytes){let c=0xffffffff;for(const b of bytes){c^=b;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
// Minimal standards-based ZIP STORE container. All paths fixed, no user-supplied filenames.
function zip(files){
  const locals=[],central=[];let offset=0,centralSize=0;
  for(const [name,value] of Object.entries(files)){
    const n=encoder.encode(name),data=encoder.encode(value),crc=crc32(data);
    const local=new Uint8Array(30+n.length),l=new DataView(local.buffer);
    l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(12,33,true);
    l.setUint32(14,crc,true);l.setUint32(18,data.length,true);l.setUint32(22,data.length,true);l.setUint16(26,n.length,true);local.set(n,30);
    const entry=new Uint8Array(46+n.length),e=new DataView(entry.buffer);
    e.setUint32(0,0x02014b50,true);e.setUint16(4,20,true);e.setUint16(6,20,true);e.setUint16(14,33,true);
    e.setUint32(16,crc,true);e.setUint32(20,data.length,true);e.setUint32(24,data.length,true);e.setUint16(28,n.length,true);e.setUint32(42,offset,true);entry.set(n,46);
    locals.push(local,data);central.push(entry);offset+=local.length+data.length;centralSize+=entry.length;
  }
  if(offset+centralSize+22>0xffffffff)throw new Error("excel-file-too-large");
  const end=new Uint8Array(22),v=new DataView(end.buffer);
  v.setUint32(0,0x06054b50,true);v.setUint16(8,central.length,true);v.setUint16(10,central.length,true);v.setUint32(12,centralSize,true);v.setUint32(16,offset,true);
  return new Blob([...locals,...central,end],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
}
export function notebookXlsx(context){
  const rows=exportRows(context);
  if(rows.length>=1048576)throw new Error("excel-too-many-rows");
  const table=[columns.map(c=>c[1]),...rows.map(r=>columns.map(c=>r[c[0]]))];
  const last="Z"+table.length;
  const sheet=declaration+'<worksheet xmlns="'+main+'"><dimension ref="A1:'+last+'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="7" width="22" customWidth="1"/><col min="8" max="8" width="70" customWidth="1"/><col min="9" max="26" width="22" customWidth="1"/></cols><sheetData>'+table.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>cell(v,j,i+1)).join("")+"</row>").join("")+'</sheetData><autoFilter ref="A1:'+last+'"/></worksheet>';
  return zip({
    "[Content_Types].xml":declaration+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    "_rels/.rels":declaration+'<Relationships xmlns="'+relationships+'"><Relationship Id="rId1" Type="'+office+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    "xl/workbook.xml":declaration+'<workbook xmlns="'+main+'" xmlns:r="'+office+'"><bookViews><workbookView/></bookViews><sheets><sheet name="Anotaciones" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels":declaration+'<Relationships xmlns="'+relationships+'"><Relationship Id="rId1" Type="'+office+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    "xl/worksheets/sheet1.xml":sheet
  });
}
export function notebookFile(context,format){
  const name=str(context.projectTitle).normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/gi,"-").replace(/^-+|-+$/g,"").slice(0,80)||"proyecto";
  const prefix="cuaderno-"+name;
  if(format==="xlsx")return {filename:prefix+".xlsx",blob:notebookXlsx(context)};
  if(format==="md")return {filename:prefix+".md",blob:new Blob([notebookMarkdown(context)],{type:"text/markdown;charset=utf-8"})};
  if(format==="apa")return {filename:prefix+"-apa.txt",blob:new Blob([notebookApa(context)],{type:"text/plain;charset=utf-8"})};
  throw new Error("unknown-export-format");
}
