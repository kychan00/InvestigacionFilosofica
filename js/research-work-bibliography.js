// Bibliographic defaults are private per saved work, not shared across users.
import {captureNoteSource,normalizeNoteInput} from "./research-notes-model.js";
import {apaKind,initialApaAuthors,parseApaAuthors} from "./research-citations-apa.js";
export const editionFields={editionLabel:"label",editionYear:"year",originalYear:"originalYear",translator:"translator",publisher:"publisher",editionUrl:"url"};
export const bibKeys=["authors","title","journal","volume","issue","pages","publisher","institution","thesisType","doi","url"];
const field=key=>"apa"+key[0].toUpperCase()+key.slice(1);
export function normalizeWorkBibliography(input){
  const {edition,bibliography}=normalizeNoteInput({type:"reflection",body:"metadata",edition:input?.edition,bibliography:input?.bibliography});
  if(bibliography.authors&&!bibliography.noAuthor)parseApaAuthors(bibliography.authors);
  return {edition,bibliography};
}
export function workBibliographicDefaults(work,saved){
  if(saved)return normalizeWorkBibliography(saved);
  if(!work)return normalizeWorkBibliography({});
  const s=captureNoteSource(work);
  return normalizeWorkBibliography({
    edition:{year:s.year,label:s.editionLabel,originalYear:s.originalYear,translator:s.translator,publisher:s.publisher,url:s.url},
    bibliography:{kind:apaKind(s),authors:initialApaAuthors(s),title:s.title,journal:s.journal,volume:s.volume,issue:s.issue,pages:s.publicationPages,publisher:s.publisher,institution:s.institution,thesisType:s.thesisType,doi:s.doi,url:s.url}
  });
}
export function writeBibliographyFields(form,value){
  const e=value?.edition||{},b=value?.bibliography||{};
  for(const [name,key] of Object.entries(editionFields))form.elements[name].value=e[key]??"";
  form.elements.apaKind.value=b.kind||"";
  form.elements.apaNoAuthor.checked=b.noAuthor===true;
  for(const key of bibKeys)form.elements[field(key)].value=b[key]??"";
}
export function readBibliographyFields(form){
  const f=form.elements;
  return {edition:Object.fromEntries(Object.entries(editionFields).map(([name,key])=>[key,f[name].value])),
    bibliography:{kind:f.apaKind.value,noAuthor:f.apaNoAuthor.checked,...Object.fromEntries(bibKeys.map(k=>[k,f[field(k)].value]))}};
}
// Manual registration: base fields are the user's input, never guessed from catalog.
export function manualBibliography(work,entered){
  const defaults=workBibliographicDefaults(work);
  const merge=(a,b)=>({...a,...Object.fromEntries(Object.entries(b||{}).filter(([,v])=>v!==""&&v!=null))});
  return normalizeWorkBibliography({edition:merge(defaults.edition,entered.edition),bibliography:merge(defaults.bibliography,entered.bibliography)});
}
