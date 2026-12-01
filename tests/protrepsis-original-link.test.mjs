import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {protrepsisOriginalRecordUrl as original} from "../src/core/protrepsis-original-link.js";
const url="http://www.protrepsis.cucsh.udg.mx/index.php/prot/article/view/10";
test("original Protrepsis record outranks DOI and PDF",()=>{
 assert.equal(original({urls:{canonical:url,doi:"https://doi.org/10.32870/prot.i1.10",openAccess:url+"/14"}}),url);
});
test("merged records can use an evidenced journal relation",()=>{
 assert.equal(original({urls:{canonical:"https://doi.org/10.32870/prot.i1.10"},sourceRecords:[{relations:[url]}]}),url);
});
test("no invented record URL, lookalike, galley or known unavailable original",()=>{
 for(const canonical of ["https://doi.org/10.32870/prot.i1.10",url+"/14",url.replace("www.protrepsis","fake.protrepsis"),url.replace("udg.mx","udg.mx.example.org")]){
  assert.equal(original({journal:"Protrepsis",urls:{canonical}}),null);
 }
 assert.equal(original({urls:{canonical:url},sourceAvailability:{status:"original-page-unavailable",originalUrl:url}}),null);
 assert.equal(original(null),null);
});
test("card-only action prioritizes original and hides redundant DOI; Dialnet styling remains separate",()=>{
 const app=readFileSync(new URL("../js/app.js",import.meta.url),"utf8");
 const card=app.slice(app.indexOf("function renderResult("));
 assert.match(card,/protrepsisOriginal \|\| resultUrl\(item\)/);
 assert.match(card,/protrepsisOriginal \? "Registro original"/);
 assert.match(card,/!protrepsisOriginal && item\.doi/);
 assert.match(card,/result-open-link result-access-green/);
 const css=readFileSync(new URL("../css/result-access-green.css",import.meta.url),"utf8");
 assert.doesNotMatch(css,/dialnet-brand-link|#record-modal/);
 assert.match(css,/forced-colors: active/);
});
