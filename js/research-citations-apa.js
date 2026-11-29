// APA 7, Spanish localization. Pure formatter; no network or guessed surnames.
const clean=v=>String(v??"").trim();
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const italic=v=>"<i>"+esc(v)+"</i>";
const validYear=v=>Number.isInteger(Number(v))&&Number(v)>0&&Number(v)<=9999?String(Number(v)):"";
const punct=v=>/[.!?…]$/.test(v)?v:v+".";
export function parseApaAuthors(value){
  return clean(value).split(";").map(clean).filter(Boolean).map(entry=>{
    if(entry.startsWith("=")&&clean(entry.slice(1)))return {surname:clean(entry.slice(1)),reference:clean(entry.slice(1))};
    const match=/^([^,]+),\s*((?:[\p{L}]\.\s*(?:-\s*)?)+)$/u.exec(entry);
    if(!match)throw new Error("apa-author-format");
    return {surname:clean(match[1]),reference:clean(match[1])+", "+clean(match[2])};
  });
}
export function initialApaAuthors(source){
  if(!source?.authors?.length)return "";
  const names=source.authors.map(a=>{
    const raw=clean(a.sourceName)||clean(a.name);
    const m=/^([^,]+),\s*(.+)$/.exec(raw);
    if(!m)return "";
    const words=m[2].split(/\s+/);
    if(words.some(w=>!/^[\p{L}]+\.?$/u.test(w)))return "";
    return clean(m[1])+", "+words.map(w=>w[0].toLocaleUpperCase("es")+".").join(" ");
  });
  return names.every(Boolean)?names.join("; "):"";
}
export function apaKind(source){
  const t=clean(source?.type).toLowerCase();
  if(["article","journal-article","journal_article","artículo","articulo"].includes(t)||source?.journal)return "article";
  if(["book","monograph","libro"].includes(t))return "book";
  if(["thesis","dissertation","doctoral-thesis","master-thesis","tesis"].includes(t))return "thesis";
  return "";
}
function locatorText(l){
  const v=clean(l?.value);
  if(!v)return "";
  const multiple=/[-–—,]/.test(v);
  return l.type==="page"?(multiple?"pp. ":"p. ")+v:l.type==="paragraph"?(multiple?"párrs. ":"párr. ")+v:l.type==="section"?"sección "+v:v;
}
function authorList(a,narrative){
  if(a.length===1)return a[0].surname;
  if(a.length===2)return a[0].surname+(narrative?" y ":" & ")+a[1].surname;
  return a[0].surname+" et al.";
}
function referenceAuthors(a){
  const names=a.map(x=>x.reference);
  return names.length>20?names.slice(0,19).join(", ")+", … "+names.at(-1):names.length>1?names.slice(0,-1).join(", ")+", & "+names.at(-1):names[0]||"";
}
export function formatApa(note,{mode="parenthetical",asParaphrase=false}={}){
  const s=note?.source||{},e=note?.edition||{},b=note?.bibliography||{};
  const kind=b.kind||apaKind(s),warnings=[];
  const title=clean(b.title||s.title);
  const explicitAuthors=clean(b.authors);
  let authors=[];
  try{authors=parseApaAuthors(explicitAuthors||initialApaAuthors(s));}catch{warnings.push("Revise el formato de autoría APA.");}
  const anonymous=b.noAuthor===true;
  if(anonymous)authors=[];
  const unresolved=!anonymous&&!authors.length;
  if(unresolved)warnings.push("Confirme la autoría en formato APA o indique expresamente que no consta.");
  if(!kind)warnings.push("Seleccione el tipo de fuente.");
  if(!title)warnings.push("Falta el título de la fuente.");
  const hasEdition=Boolean(clean(e.label)||e.year||e.originalYear||clean(e.translator)||clean(e.publisher)||clean(e.url));
  const year=validYear(e.year)||(!hasEdition?validYear(s.year):"")||"s. f.";
  if(year==="s. f.")warnings.push("Año de la edición consultada no indicado.");
  const original=validYear(e.originalYear);
  const dates=original&&year!=="s. f."&&Number(original)<=Number(year)&&original!==year?original+"/"+year:year;
  if(original&&year!=="s. f."&&Number(original)>Number(year))warnings.push("El año original es posterior a la edición.");
  const locator=locatorText(note.locator);
  const quote=note.type==="quote";
  if(quote&&!locator)warnings.push("La cita textual necesita un localizador.");
  const citationReady=!unresolved&&Boolean(kind&&title)&&(!quote||Boolean(locator));
  const name=authors.length?authorList(authors,mode==="narrative"):(kind==="article"?'“'+title+'”':title);
  const citation=mode==="narrative"?name+" ("+dates+")":"("+[name,dates,locator].filter(Boolean).join(", ")+")";
  const tail=mode==="narrative"?(locator?" ("+locator+")":""):" "+citation;
  const body=String(note.body??"");
  const count=body.trim().split(/\s+/u).filter(Boolean).length;
  const block=quote&&count>=40;
  let text=citation,html=esc(citation);
  if(quote&&citationReady){
    if(block){
      const lead=mode==="narrative"?citation+":\n":"";
      text=lead+punct(body)+(tail?" "+tail.trim():"");
      html=esc(lead).replace(/\n/g,"<br>")+'<blockquote style="margin-left:0.5in;white-space:pre-wrap;font-style:normal">'+esc(punct(body))+(tail?" "+esc(tail.trim()):"")+"</blockquote>";
    }else{
      text=(mode==="narrative"?citation+" ":"")+"“"+body+"”"+tail+".";
      html=esc(text).replace(/\n/g,"<br>");
    }
  }else if(!quote&&asParaphrase&&citationReady){
    // Explicit user action only; personal reflections are not attributed automatically.
    text=mode==="narrative"?citation+" "+punct(body)+(locator?" ("+locator+")":""):body.replace(/\.$/,"")+" "+citation+".";
    html=esc(text).replace(/\n/g,"<br>");
  }
  const journal=clean(b.journal||s.journal),volume=clean(b.volume||s.volume),issue=clean(b.issue||s.issue),pages=clean(b.pages||s.publicationPages);
  const publisher=clean(e.publisher||b.publisher||(!hasEdition?s.publisher:""));
  const institution=clean(b.institution);
  // A different edition may have a different DOI; do not reuse the original DOI.
  const doi=clean(b.doi||(!hasEdition?s.doi:"")).replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,"");
  const candidate=clean(e.url||b.url||(!hasEdition?s.url:""));
  let link="";
  if(/^10\.\d{4,9}\/\S+$/i.test(doi))link="https://doi.org/"+doi;
  else try{const u=new URL(candidate);if(["http:","https:"].includes(u.protocol)&&!u.username&&!u.password)link=u.href;}catch{}
  if(kind==="article"&&!journal)warnings.push("Falta el nombre de la revista.");
  if(kind==="book"&&!publisher)warnings.push("Falta la editorial de la edición consultada.");
  if(kind==="thesis"&&!institution)warnings.push("Falta la institución de la tesis.");
  let referenceReady=citationReady&&(kind==="article"?Boolean(journal):kind==="book"?Boolean(publisher):kind==="thesis"?Boolean(institution):false);
  let segments=[];
  const add=(v,i=false)=>{if(v)segments.push({text:v,italic:i});};
  const a=referenceAuthors(authors);
  if(a){add(punct(a)+" ("+year+"). ");}
  const article=kind==="article";
  add(title, !article);
  if(!a)add(". ("+year+"). ");else add(article?". ":"");
  if(article){
    add(journal,true);
    if(volume){add(", ");add(volume,true);}
    if(issue)add((volume?"":", ")+"("+issue+")");
    if(pages)add(", "+pages);
    add(".");
  }else if(kind==="book"){
    const extra=[clean(e.translator)?clean(e.translator)+", Trad.":"",clean(e.label)].filter(Boolean);
    if(extra.length)add(" ("+extra.join("; ")+")");
    add(". "+publisher+".");
  }else if(kind==="thesis"){
    add(" ["+ (clean(b.thesisType)||"Tesis")+", "+institution+"].");
  }
  if(link)add(" "+link);
  if(original&&dates.includes("/"))add(" (Trabajo original publicado en "+original+").");
  const reference=segments.map(x=>x.text).join("");
  const referenceHtml=segments.map(x=>x.italic?italic(x.text):esc(x.text)).join("");
  return {text,html,reference,referenceHtml,citation,citationReady,referenceReady,block,warnings,count};
}
