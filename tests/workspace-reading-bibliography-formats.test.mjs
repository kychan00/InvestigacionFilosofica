import test from "node:test";
import assert from "node:assert/strict";
import {createSyntheticReadingBibliography} from "../js/workspace/application/reading-bibliography.js";
import {prepareReadingBibliographyExport as prepare,confirmReadingBibliographyExport as confirm} from "../js/workspace/application/reading-bibliography-export.js";
import {normalizeWorkBibliography} from "../js/research-work-bibliography.js";
const uid="alice",scope={scopeKind:"project",projectId:"p"};
function setup(records){
 const works=records.map((_,i)=>({id:"w"+i,title:"Obra QA "+i,type:"book"}));
 const bibliographies=records.map((fields,i)=>({id:works[i].id,...normalizeWorkBibliography(fields)}));
 const bibliography=createSyntheticReadingBibliography({uid,scope,snapshot:{synthetic:true,uid,projectId:"p",library:works,works,notes:[],bibliographies}});
 const selections=works.map(w=>({origin:"privateRecord",ref:{kind:"workProject",...scope,id:w.id}}));
 const review=prepare({bibliography,selections});
 const decisions=review.entries.map(e=>({key:e.key,include:e.reference!==null,acknowledgeWarnings:true}));
 const result=confirm({bibliography,review,decisions,confirmed:true});
 return Object.fromEntries(result.files.map(f=>[f.path,f.content]));
}
const book=(patch={})=>({edition:{year:2020,originalYear:1900,publisher:"Editorial QA",translator:"Traductora QA"},bibliography:{kind:"book",title:"Obra QA",authors:"QA, A."},...patch});
test("interchange exports confirmed entries only, with independent file-local IDs",()=>{
 const files=setup([book(),book(),{edition:{},bibliography:{kind:"book"}}]);
 const csl=JSON.parse(files["bibliografia-csl.json"]);
 assert.equal(csl.length,2);assert.notEqual(csl[0].id,csl[1].id);
 assert.equal((files["bibliografia.bib"].match(/^@book\{/gm)||[]).length,2);
 assert.equal((files["bibliografia.ris"].match(/^TY  - BOOK/gm)||[]).length,2);
 assert.equal((files["bibliografia-apa.html"].match(/<p>/g)||[]).length,2);
 for(const name of ["bibliografia-csl.json","bibliografia.ris","bibliografia.bib","bibliografia-apa.html"])assert.doesNotMatch(files[name],/privateRecord|workProject|alice/);
});
test("CSL preserves explicit author initials, translation and original date",()=>{
 const files=setup([book()]),[item]=JSON.parse(files["bibliografia-csl.json"]);
 assert.deepEqual(item.author,[{family:"QA",given:"A."}]);
 assert.deepEqual(item.translator,[{literal:"Traductora QA"}]);
 assert.deepEqual(item.issued,{"date-parts":[[2020]]});assert.deepEqual(item["original-date"],{"date-parts":[[1900]]});
 assert.match(files["bibliografia.bib"],/origdate = \{1900\}/);
 assert.match(files["bibliografia-apa.html"],/<i>Obra QA<\/i>/);
});
test("unknown year and declared absence of author do not produce invented values",()=>{
 const files=setup([book({edition:{publisher:"Editorial QA"},bibliography:{kind:"book",title:"Obra QA",noAuthor:true}})]);
 const [item]=JSON.parse(files["bibliografia-csl.json"]);assert.equal(Object.hasOwn(item,"issued"),false);assert.equal(Object.hasOwn(item,"author"),false);
 assert.doesNotMatch(files["bibliografia.bib"],/year =|author =/);
 assert.doesNotMatch(files["bibliografia.ris"],/^PY  -|^AU  -/m);
});
test("institutional authors preserve literal identity without inventing given names",()=>{
 const files=setup([book({bibliography:{kind:"book",title:"Obra QA",authors:"=Instituto de Filosofía"}})]);
 assert.deepEqual(JSON.parse(files["bibliografia-csl.json"])[0].author,[{literal:"Instituto de Filosofía"}]);
 assert.match(files["bibliografia.bib"],/author = \{\{Instituto de Filosofía\}\}/);
});
test("journal page range and thesis type stay distinct",()=>{
 const files=setup([{edition:{year:2024},bibliography:{kind:"article",title:"Artículo QA",authors:"QA, A.",journal:"Revista QA",volume:"2",issue:"3",pages:"12–30",doi:"10.1234/qa"}},{edition:{year:2023},bibliography:{kind:"thesis",title:"Tesis QA",authors:"QA, A.",institution:"Universidad QA",thesisType:"Tesis de maestría"}}]);
 const items=JSON.parse(files["bibliografia-csl.json"]),article=items.find(i=>i.type==="article-journal"),thesis=items.find(i=>i.type==="thesis");
 assert.equal(article["container-title"],"Revista QA");assert.equal(article.page,"12–30");assert.equal(thesis.genre,"Tesis de maestría");
 assert.match(files["bibliografia.ris"],/SP  - 12\r\nEP  - 30/);
 assert.match(files["bibliografia.bib"],/@thesis\{/);assert.match(files["bibliografia.bib"],/pages = \{12--30\}/);
});
test("HTML and BibTeX escape hostile-looking metadata rather than creating markup or commands",()=>{
 const files=setup([book({bibliography:{kind:"book",title:"<script>alert(1)</script> {QA} & 50% \\input{file}",authors:"QA, A."}})]);
 assert.doesNotMatch(files["bibliografia-apa.html"],/<script>/);assert.match(files["bibliografia-apa.html"],/&lt;script&gt;/);
 assert.match(files["bibliografia.bib"],/\\textbackslash\{\}input\\\{file\\\}/);
 assert.match(files["bibliografia.bib"],/50\\%/);
});
test("structured RIS fields cannot inject a second record through Unicode line separators",()=>{
 const files=setup([book({bibliography:{kind:"book",title:"QA\u2028TY  - JOUR",authors:"QA, A."}})]);
 assert.equal((files["bibliografia.ris"].match(/^TY  - /gm)||[]).length,1);
 assert.match(files["bibliografia.ris"],/TI  - QA TY - JOUR/);
});

test("BibLaTeX DOI and URL remain verbatim rather than acquiring text escapes",()=>{
 const url="https://example.org/edition?name=qa_1&search=%20";
 const doi="10.1234/qa_1";
 const files=setup([book({edition:{year:2020,publisher:"Editorial QA",url},bibliography:{kind:"book",title:"Obra QA",authors:"QA, A.",doi}})]);
 assert.ok(files["bibliografia.bib"].includes("doi = {"+doi+"}"));
 assert.ok(files["bibliografia.bib"].includes("url = {"+url+"}"));
 const [item]=JSON.parse(files["bibliografia-csl.json"]);assert.equal(item.DOI,doi);assert.equal(item.URL,url);
});
test("incompatible verbatim delimiters produce a review warning instead of corrupting BibLaTeX",()=>{
 const doi="10.1234/qa{1}";
 const files=setup([book({bibliography:{kind:"book",title:"Obra QA",authors:"QA, A.",doi}})]);
 assert.doesNotMatch(files["bibliografia.bib"],/doi =/);
 assert.equal(JSON.parse(files["bibliografia-csl.json"])[0].DOI,doi);
 assert.ok(JSON.parse(files["revision-bibliografica.json"]).included[0].warnings.some(w=>w.includes("BibLaTeX omitirá el DOI")));
});
