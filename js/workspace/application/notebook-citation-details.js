// Human-readable historical metadata; never read from the current note
// or infer the consulted edition from a catalog publication year.
export function notebookCitationDetails(p){
 const e=p.consultedEdition??{},b=p.bibliography??{},s=p.sourceSnapshot;
 const out=[];
 const add=(label,value)=>{if(value!==null&&value!==undefined&&value!=="")out.push(Object.freeze({label,value:String(value)}));};
 add("Obra registrada",s.title);add("Autoría registrada",s.authors?.map(a=>a.name).join("; "));
 add("Título bibliográfico registrado",b.title);add("Autoría APA registrada",b.authors);if(b.noAuthor===true)add("Autoría APA","Sin autor declarado");
 add("Edición consultada",e.label);add("Año consultado",e.year);add("Año original declarado",e.originalYear);
 add("Traductor",e.translator);add("Editorial consultada",e.publisher);add("URL consultada",e.url);
 for(const [label,key] of [["Tipo bibliográfico","kind"],["Revista","journal"],["Volumen","volume"],["Número","issue"],["Páginas de publicación","pages"],["Editorial bibliográfica","publisher"],["Institución","institution"],["Tipo de tesis","thesisType"],["DOI bibliográfico","doi"],["URL bibliográfica","url"]])add(label,b[key]);
 if(!p.consultedEdition||!Object.values(e).some(v=>v!==null&&v!==""))add("Edición consultada","No especificada");
 add("Localizador",p.locator.kind+": "+p.locator.value);add("Nota de origen",p.noteRef.id);
 add("Revisión de nota",p.noteRevision??"No registrada");
 return Object.freeze(out);
}
