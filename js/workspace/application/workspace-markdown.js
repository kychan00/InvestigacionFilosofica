import {decodeWorkspaceBackup} from "./workspace-backup.js";
import {isKnownBlock,isNotebookCitationBlock} from "../domain/block-schema.js";
import {notebookCitationDetails} from "./notebook-citation-details.js";
import {repositoryFail as fail} from "./workspace-repository-contract.js";

const order=(a,b)=>a.rank-b.rank||(a.id<b.id?-1:a.id>b.id?1:0);
const roles={reflection:"Reflexión",hypothesis:"Hipótesis",question:"Pregunta",paraphrase:"Paráfrasis",objection:"Objeción",synthesis:"Síntesis"};
const locators={page:"p.",paragraph:"párr.",section:"sección",other:"localizador"};
const markOrder=["code","bold","italic","strike","link"];
const portable=new Set(markOrder);
const maxOutput=40*1024*1024;
// Escape all ASCII punctuation from user text. Never pass raw HTML, images,
// wikilinks, Markdown destinations or frontmatter from the document.
function literal(s){
  return String(s).replace(/\r\n?/g,"\n").split("\n").map(line=>{
    let result="",leading=true;
    for(let i=0;i<line.length;i++){
      const c=line[i],n=c.charCodeAt(0);
      if(c==="\t")result+="&#9;";
      else if(c===" "&&(leading||i===line.length-1))result+="&#32;";
      else if(n>=33&&n<=47||n>=58&&n<=64||n>=91&&n<=96||n>=123&&n<=126)result+="\\"+c;
      else if(n<32||n===127)result+="�";
      else result+=c;
      if(c!==" "&&c!=="\t")leading=false;
    }
    return result;
  }).join("  \n");
}
const single=s=>literal(String(s).replace(/\r\n?|\n/g," "));
const link=(label,path)=>"["+single(label)+"]("+path+")";
function inlineCode(s){
  const tick=String.fromCharCode(96);
  // CommonMark code spans normalize newlines; caller passes a single line.
  const runs=s.match(new RegExp(tick+"+","g"))??[];
  const fence=tick.repeat(Math.max(0,...runs.map(x=>x.length))+1);
  if(!s.trim()||/[\u0000-\u001f\u007f]/.test(s))return null;
  const pad=s.startsWith(" ")||s.endsWith(" ")||s.startsWith(tick)||s.endsWith(tick)?" ":"";
  return fence+pad+s+pad+fence;
}
function safeDestination(href){
  const u=new URL(href);
  if(!["http:","https:"].includes(u.protocol)||u.username||u.password)fail("INVALID","Enlace no permitido.");
  return "<"+u.href.replace(/[<>()\\\u0020\u007f]/g,c=>"%"+c.charCodeAt(0).toString(16).padStart(2,"0").toUpperCase())+">";
}
function rich(content,warnings){
  const runs=[];
  for(const seg of content){
    if(!seg.text)continue;
    const marks=(seg.marks??[]).slice().sort((a,b)=>a.type.localeCompare(b.type));
    const signature=JSON.stringify(marks),last=runs.at(-1);
    if(last?.signature===signature)last.text+=seg.text;else runs.push({text:seg.text,marks,signature});
  }
  return runs.map(run=>{
    const marks=new Map(run.marks.map(m=>[m.type,m]));
    for(const mark of marks.keys())if(!portable.has(mark))warnings.add("mark:"+mark);
    return run.text.replace(/\r\n?/g,"\n").split("\n").map(line=>{
      if(!line.trim())return literal(line);
      const leading=line.match(/^\s*/u)[0],trailing=line.match(/\s*$/u)[0];
      const core=line.slice(leading.length,line.length-trailing.length);
      let out=literal(core);
      // Code takes precedence over other presentation marks; preserve explicit links.
      if(marks.has("code")){
        const code=inlineCode(core);
        if(code===null){warnings.add("mark:code");}else out=code;
        for(const type of ["bold","italic","strike"])if(marks.has(type))warnings.add("combination:code+"+type);
      }else{
        if(marks.has("bold"))out="**"+out+"**";
        if(marks.has("italic"))out="*"+out+"*";
        if(marks.has("strike"))out="~~"+out+"~~";
      }
      if(marks.has("link"))out="["+out+"]("+safeDestination(marks.get("link").href)+")";
      return literal(leading)+out+literal(trailing);
    }).join("  \n");
  }).join("");
}
function quote(text){return text.split("\n").map(line=>"> "+line).join("\n");}
function list(items,kind,warnings,depth=0){
  const prefix="    ".repeat(depth);
  return items.flatMap((item,i)=>{
    const marker=kind==="ordered"?(i+1)+". ":"- ";
    const lines=rich(item.content,warnings).split("\n");
    return [prefix+marker+lines[0],...lines.slice(1).map(l=>prefix+" ".repeat(marker.length)+l),...(item.children?.length?[list(item.children,kind,warnings,depth+1)]:[])];
  }).join("\n");
}
const describeRef=ref=>ref.kind+" / "+ref.scopeKind+(ref.projectId?" / "+ref.projectId:"")+" / "+ref.id;
function renderBlock(b,ctx){
  const {warnings,paths,pages}=ctx,p=b.payload;
  if(isNotebookCitationBlock(b)){
    warnings.add("reference:external");warnings.add("citation:v2-read-only");
    return quote(literal(p.literal))+"\n\n**Captura histórica (solo lectura):**\n\n"+notebookCitationDetails(p).map(({label,value})=>"**"+single(label)+":** "+single(value)).join("\n\n")+"\n\n**Fuente registrada:** "+single(describeRef(p.sourceRef))+"\n\nConsulte el respaldo JSON para la evidencia completa.";
  }
  if(!isKnownBlock(b)){warnings.add("block:"+b.type+"@"+b.typeVersion);return "**Bloque no compatible con Markdown:** "+single(b.type)+" (versión "+b.typeVersion+"). Consulte el respaldo JSON.";}
  switch(b.type){
    case "paragraph":return (p.semanticRole?"**"+roles[p.semanticRole]+":** ":"")+rich(p.content,warnings);
    case "heading":return "#".repeat(p.level+1)+" "+rich(p.content,warnings).replace(/  \n/g," ");
    case "quoteText":return quote(rich(p.content,warnings))+(p.attribution?"\n\n— "+literal(p.attribution):"");
    case "divider":return "---";
    case "todo":{
      const lines=rich(p.content,warnings).split("\n");
      return "- ["+(p.checked?"x":" ")+"] "+lines[0]+lines.slice(1).map(l=>"\n  "+l).join("");
    }
    case "list":return list(p.items,p.kind,warnings);
    case "pageRef":{
      const target=paths.get(p.ref.id),page=pages.get(p.ref.id);
      if(target&&page)return "Página relacionada: "+link(page.title,target);
      warnings.add("reference:page-unavailable");
      return "Página relacionada no incluida: "+single(page?.title??p.ref.id)+" (ID: "+single(p.ref.id)+").";
    }
    case "workRef":case "noteRef":
      warnings.add("reference:external");
      return (b.type==="workRef"?"Referencia a obra: ":"Referencia a nota: ")+single(describeRef(p.ref))+" (contenido externo no incluido).";
    case "citationRef":{
      const e=p.edition;
      const metadata=[e.author,e.year&&"("+e.year+")",e.title,e.publisher,e.identifier&&"Identificador: "+e.identifier].filter(Boolean).map(single).join(" · ");
      warnings.add("reference:external");
      return quote(literal(p.literal))+"\n\n**Edición consultada:** "+metadata+"\n\n**Localizador:** "+locators[p.locator.kind]+" "+single(p.locator.value)+
        "\n\n**Fuente registrada:** "+single(describeRef(p.sourceRef))+(p.noteRef?"\n\n**Nota de origen:** "+single(describeRef(p.noteRef))+(p.noteRevision?" · revisión "+p.noteRevision:""):"");
    }
  }
}
// Returns an immutable flat bundle of Markdown files, not a filesystem writer.
// Page names are numeric and collision-free even on case-insensitive filesystems.
export function exportWorkspaceMarkdown(text,{includeArchived=false,includeDrafts=false}={}){
  if(typeof includeArchived!=="boolean"||typeof includeDrafts!=="boolean")fail("INVALID","Opciones de exportación inválidas.");
  const {data,summary}=decodeWorkspaceBackup(text),c=data.confirmed;
  const pages=new Map(c.pages.map(p=>[p.id,p])),docs=new Map(c.documents.map(d=>[d.pageId,d]));
  const children=new Map(),paths=new Map(),warnings=new Set(),visible=[];
  for(const p of c.pages){const siblings=children.get(p.parentPageId)??[];siblings.push(p);children.set(p.parentPageId,siblings);}
  for(const siblings of children.values())siblings.sort(order);
  function walk(parent=null,depth=0,hidden=false){
    for(const p of children.get(parent)??[]){
      const archived=hidden||p.status==="trashed";
      if(archived&&!includeArchived)continue;
      visible.push({page:p,depth,archived});walk(p.id,depth+1,archived);
    }
  }
  walk();
  visible.forEach(({page},i)=>paths.set(page.id,"page-"+String(i+1).padStart(4,"0")+".md"));
  const ctx={warnings,paths,pages},files=[];
  let bytes=0,blockCount=0;
  function add(path,content){
    const body=content.trimEnd()+"\n";
    bytes+=new TextEncoder().encode(body).length;
    if(bytes>maxOutput)fail("LIMIT","Exportación Markdown supera 40 MiB; use el respaldo JSON.");
    files.push(Object.freeze({path,content:body}));
  }
  const index=["# Investigación · Índice","","Exportación documental de contenido confirmado. El respaldo restaurable es JSON.",""];
  for(const {page,depth,archived} of visible)index.push("    ".repeat(depth)+"- "+link(page.title,paths.get(page.id))+(archived?" (archivada)":""));
  index.push("","Versiones históricas y contenido externo no incluidos. No es un respaldo restaurable.");
  if(includeDrafts&&summary.pendingBlocks)index.push("","[Borradores pendientes](borradores.md) — separados del contenido confirmado.");
  if(summary.uncertain)index.push("","Existe una operación sin confirmar; consulte el respaldo JSON. No se ejecutó.");
  add("index.md",index.join("\n"));
  for(const {page,archived} of visible){
    const parts=["# "+single(page.title),"[Índice](index.md)"];
    if(page.parentPageId!==null&&paths.has(page.parentPageId))parts.push("Página superior: "+link(pages.get(page.parentPageId).title,paths.get(page.parentPageId)));
    if(archived)parts.push("**Página archivada o descendiente de una página archivada.**");
    const blocks=docs.get(page.id).blocks.slice().sort(order);
    for(const b of blocks){
      if(b.status==="trashed"&&!includeArchived)continue;
      blockCount++;
      const rendered=renderBlock(b,ctx);
      if(b.status==="trashed")parts.push("**Bloque archivado:**");
      if(rendered)parts.push(rendered);
    }
    const sub=(children.get(page.id)??[]).filter(p=>paths.has(p.id));
    if(sub.length)parts.push("## Subpáginas\n\n"+sub.map(p=>"- "+link(p.title,paths.get(p.id))).join("\n"));
    add(paths.get(page.id),parts.join("\n\n"));
  }
  if(includeDrafts&&summary.pendingBlocks){
    const parts=["# Borradores pendientes","**No confirmados. No forman parte del contenido confirmado.**","[Índice](index.md)"];
    for(const p of data.pending)for(const b of p.blocks){
      parts.push("## "+single(pages.get(p.pageId).title)+" · bloque "+single(b.blockId),
        "Revisión base: "+b.baseRevision+" · Estado: "+single(b.state),
        renderBlock({type:b.type,typeVersion:b.typeVersion,payload:b.draft},ctx));
    }
    add("borradores.md",parts.join("\n\n"));
  }
  if(summary.checkpoints)warnings.add("history:json-only");
  if(summary.uncertain)warnings.add("uncertain:json-only");
  if(summary.pendingBlocks&&!includeDrafts)warnings.add("drafts:excluded");
  const report=Object.freeze({pages:visible.length,blocks:blockCount,files:files.length,bytes,excludedPages:summary.pages-visible.length,excludedBlocks:summary.blocks-blockCount,excludedCheckpoints:summary.checkpoints,exportedDrafts:includeDrafts?summary.pendingBlocks:0,warnings:Object.freeze([...warnings].sort()),restorable:false});
  return Object.freeze({files:Object.freeze(files),report});
}
