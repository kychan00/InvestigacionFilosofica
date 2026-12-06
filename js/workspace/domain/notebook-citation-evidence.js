// Strict evidence contract for citationRef v2, independent of storage and editor.
const plain=v=>v!==null&&typeof v==="object"&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const own=(v,k)=>Object.hasOwn(v,k);
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const invalid=()=>{throw new TypeError("Captura académica incompatible.");};
function shape(v,required,optional=[]){
 if(!plain(v)||required.some(k=>!own(v,k))||Object.keys(v).some(k=>!required.includes(k)&&!optional.includes(k)))invalid();
}
function text(v,max,required=false){if(typeof v!=="string"||v.length>max||required&&!v.trim())invalid();return v;}
function year(v){if(v!==null&&(!Number.isInteger(v)||v<1||v>9999))invalid();}
function url(v){text(v,2048);if(!v)return;try{const u=new URL(v);if(!/^https?:\/\//i.test(v)||!["http:","https:"].includes(u.protocol)||u.username||u.password||/[\u0000-\u0020\u007f\\]/u.test(v))invalid();}catch{invalid();}}
const sourceText={sourceRecordId:700,type:120,journal:500,doi:300,volume:80,issue:80,publicationPages:100,publisher:500,institution:500,thesisType:120,editionLabel:240,translator:500};
const editionText={label:240,translator:500,publisher:500};
const bibText={authors:12000,title:600,journal:500,volume:80,issue:80,pages:100,publisher:500,institution:500,thesisType:120,doi:300};
function fields(v,spec){for(const [k,max] of Object.entries(spec))if(own(v,k))text(v[k],max);}
function source(v,ref){
 shape(v,["workId","title"],[...Object.keys(sourceText),"authors","year","originalYear","url"]);
 if(v.workId!==ref.id)invalid();text(v.title,600,true);fields(v,sourceText);
 for(const k of ["year","originalYear"])if(own(v,k))year(v[k]);
 if(own(v,"url"))url(v.url);
 if(own(v,"authors")){
  if(!Array.isArray(v.authors)||v.authors.length>40)invalid();
  for(const a of v.authors){shape(a,["name"],["id","orcid","sourceName"]);text(a.name,300,true);fields(a,{id:500,orcid:120,sourceName:300});}
 }
}
function edition(v){
 if(v===null)return;
 shape(v,[],[...Object.keys(editionText),"year","originalYear","url"]);fields(v,editionText);
 for(const k of ["year","originalYear"])if(own(v,k))year(v[k]);
 if(own(v,"url"))url(v.url);
}
function bibliography(v){
 if(v===null)return;
 shape(v,[],[...Object.keys(bibText),"kind","noAuthor","url"]);fields(v,bibText);
 if(own(v,"kind")&&!["","article","book","thesis"].includes(v.kind))invalid();
 if(own(v,"noAuthor")&&typeof v.noAuthor!=="boolean")invalid();
 if(own(v,"url"))url(v.url);
}
export function validateNotebookCitationEvidence(value,scope,{validateRef,maxBytes=32768}){
 if(typeof validateRef!=="function")invalid();
 shape(value,["schemaVersion","kind","literal","sourceRef","noteRef","sourceSnapshot","consultedEdition","bibliography","locator"],["noteRevision"]);
 if(value.schemaVersion!==1||value.kind!=="notebookCitation"||scope.scopeKind!=="project")invalid();
 validateRef(value.sourceRef,["workProject"],scope);
 validateRef(value.noteRef,["note"],scope);
 if(value.sourceRef.kind!=="workProject")invalid();
 if(own(value,"noteRevision")&&(!Number.isSafeInteger(value.noteRevision)||value.noteRevision<1))invalid();
 text(value.literal,24000,true);source(value.sourceSnapshot,value.sourceRef);edition(value.consultedEdition);bibliography(value.bibliography);
 shape(value.locator,["kind","value"]);if(!["page","paragraph","section","other"].includes(value.locator.kind))invalid();text(value.locator.value,120,true);
 const json=JSON.stringify(value);
 if(new TextEncoder().encode(json).length>maxBytes)throw new RangeError("La captura supera 32 KiB; no se recortará la cita.");
 return freeze(JSON.parse(json));
}
