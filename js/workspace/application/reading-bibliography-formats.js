import {formatApa,parseApaAuthors} from "../../research-citations-apa.js";
import {repositoryFail as fail} from "./workspace-repository-contract.js";

// Only used after the review contract has re-read and confirmed its entries.
// Structured formats intentionally contain no private IDs, note body,
// locator, source snapshot, excluded records or internal review metadata.
const one=value=>String(value??"").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/gu," ").replace(/\s+/gu," ").trim();
const year=value=>Number.isInteger(value)&&value>=1&&value<=9999?value:null;
const htmlEsc=value=>String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function safeUrl(value){
 try{const u=new URL(value);return ["http:","https:"].includes(u.protocol)&&!u.username&&!u.password?u.href:"";}catch{return "";}
}
// DOI and URL are verbatim in BibLaTeX, not typeset text.
const safeVerbatim=value=>!/[{}\\\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(value);
function identifiers(e,b){
 const doi=String(b.doi??"").trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,"");
 return {doi:/^10\.\d{4,9}\/\S+$/i.test(doi)?doi:"",url:safeUrl(e.url||b.url)};
}
export function readingExchangeWarnings(metadata){
 const e=metadata.fields?.edition??metadata.consultedEdition??{},b=metadata.fields?.bibliography??metadata.bibliography??{};
 const {doi,url}=identifiers(e,b),warnings=[];
 if(doi&&!safeVerbatim(doi))warnings.push("BibLaTeX omitirá el DOI por delimitadores incompatibles; se conserva en los otros formatos.");
 if(url&&!safeVerbatim(url))warnings.push("BibLaTeX omitirá la URL por delimitadores incompatibles; se conserva en los otros formatos.");
 return warnings;
}
function names(value){
 const entries=String(value??"").split(";").map(s=>s.trim()).filter(Boolean);
 const parsed=parseApaAuthors(value);
 return parsed.map((name,i)=>entries[i].startsWith("=")?{literal:one(name.surname)}:{family:one(name.surname),given:one(name.reference.slice(name.surname.length+2))});
}
function record(entry,index){
 const m=entry.metadata,e=m.fields?.edition??m.consultedEdition??{},b=m.fields?.bibliography??m.bibliography??{};
 const apa=formatApa({type:"reflection",source:{},edition:e,bibliography:b});
 if(!apa.referenceReady||apa.reference!==entry.reference||!["article","book","thesis"].includes(b.kind))fail("INVALID","Referencia no confirmada para intercambio.");
 const id="ref"+String(index+1).padStart(4,"0");
 const authors=b.noAuthor?[]:names(b.authors);
 const {doi,url}=identifiers(e,b);
 return {id,kind:b.kind,title:one(b.title),authors,year:year(e.year),originalYear:year(e.originalYear),translator:one(e.translator),edition:one(e.label),
  publisher:one(e.publisher||b.publisher),institution:one(b.institution),thesisType:one(b.thesisType),journal:one(b.journal),
  volume:one(b.volume),issue:one(b.issue),pages:one(b.pages),doi,url,html:apa.referenceHtml};
}
function put(target,key,value){if(value!==""&&value!==null&&value!==undefined)target[key]=value;}
function csl(r){
 const item={id:r.id,type:{article:"article-journal",book:"book",thesis:"thesis"}[r.kind],title:r.title};
 if(r.authors.length)item.author=r.authors;
 if(r.year)item.issued={"date-parts":[[r.year]]};
 if(r.originalYear)item["original-date"]={"date-parts":[[r.originalYear]]};
 if(r.translator)item.translator=[{literal:r.translator}];
 if(r.kind==="article"){put(item,"container-title",r.journal);put(item,"volume",r.volume);put(item,"issue",r.issue);put(item,"page",r.pages);}
 if(r.kind==="book"){put(item,"publisher",r.publisher);put(item,"edition",r.edition);}
 if(r.kind==="thesis"){put(item,"publisher",r.institution);put(item,"genre",r.thesisType);}
 put(item,"DOI",r.doi);put(item,"URL",r.url);return item;
}
const latexMap={"\\":"\\textbackslash{}","{":"\\{","}":"\\}","%":"\\%","$":"\\$","&":"\\&","#":"\\#","_":"\\_","^":"\\textasciicircum{}","~":"\\textasciitilde{}"};
const tex=value=>one(value).replace(/[\\{}%$&#_^~]/gu,c=>latexMap[c]);
function bib(r){
 const fields=[];
 const add=(key,value)=>{if(value!==""&&value!==null&&value!==undefined)fields.push("  "+key+" = {"+tex(value)+"}");};
 const name=n=>n.literal?"{"+tex(n.literal)+"}":"{"+tex(n.family)+"}, "+tex(n.given);
 if(r.authors.length)fields.push("  author = {"+r.authors.map(name).join(" and ")+"}");
 add("title",r.title);add("year",r.year);add("origdate",r.originalYear);
 if(r.translator)fields.push("  translator = {{"+tex(r.translator)+"}}");
 if(r.kind==="article"){add("journal",r.journal);add("volume",r.volume);add("number",r.issue);add("pages",r.pages.replace(/(\d)\s*[-–—]\s*(?=\d)/gu,"$1--"));}
 if(r.kind==="book"){add("publisher",r.publisher);add("edition",r.edition);}
 if(r.kind==="thesis"){add("institution",r.institution);add("type",r.thesisType);}
 for(const [key,value] of [["doi",r.doi],["url",r.url]])if(value&&safeVerbatim(value))fields.push("  "+key+" = {"+value+"}");
 return "@"+r.kind+"{"+r.id+",\n"+fields.join(",\n")+"\n}";
}
function ris(r){
 const lines=["TY  - "+{article:"JOUR",book:"BOOK",thesis:"THES"}[r.kind]];
 const add=(tag,value)=>{if(value!==""&&value!==null&&value!==undefined)lines.push(tag+"  - "+one(value));};
 add("ID",r.id);add("TI",r.title);
 for(const a of r.authors)add("AU",a.literal??a.family+", "+a.given);
 add("PY",r.year);
 if(r.kind==="article"){
  add("JF",r.journal);add("VL",r.volume);add("IS",r.issue);
  const range=/^(\d+)\s*[-–—]\s*(\d+)$/u.exec(r.pages);
  add("SP",range?range[1]:r.pages);if(range)add("EP",range[2]);
 }
 if(r.kind==="book"){add("PB",r.publisher);add("ET",r.edition);}
 if(r.kind==="thesis"){add("PB",r.institution);add("M3",r.thesisType);}
 add("DO",r.doi);add("UR",r.url);
 // Original dates and literal translator names have no reliable portable
 // mapping in the chosen RIS subset. The review manifest retains them.
 lines.push("ER  - ");return lines.join("\r\n");
}
export function buildReadingExchangeFiles(included){
 const records=included.map(record);
 // The only markup from the formatter is escaped text and <i> elements.
 // Re-check the narrow markup contract before delivering an HTML file.
 const paragraphs=records.map(r=>{
  if(/[<>]/u.test(r.html.replace(/<\/?i>/gu,"")))fail("INVALID","Formato APA enriquecido incompatible.");
  return "<p>"+r.html+"</p>";
 }).join("\n");
 const html='<!doctype html>\n<html lang="es"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><title>Bibliografía</title><style>body{max-width:42rem;margin:2rem auto;padding:0 1rem;font:12pt Georgia,serif;line-height:2}p{margin:0;padding-left:.5in;text-indent:-.5in}h1{text-align:center;font-size:1.1em}</style></head><body><h1>'+htmlEsc("Referencias")+'</h1>\n'+paragraphs+'\n</body></html>\n';
 return [
  {path:"bibliografia-apa.html",mediaType:"text/html",content:html},
  {path:"bibliografia.bib",mediaType:"application/x-bibtex",content:records.map(bib).join("\n\n")+"\n"},
  {path:"bibliografia.ris",mediaType:"application/x-research-info-systems",content:records.map(ris).join("\r\n\r\n")+"\r\n"},
  {path:"bibliografia-csl.json",mediaType:"application/json",content:JSON.stringify(records.map(csl),null,2)+"\n"}
 ];
}
