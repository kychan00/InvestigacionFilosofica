import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("progress and final search use keyed card reconciliation",()=>{
 const app=read("js/app.js"),reconcile=read("js/result-card-reconcile.js");
 assert.match(app,/data-result-card-key="\$\{escapeHtml\(resultIdentityKey\(item\)/);
 assert.match(app,/reconcileResultMarkup\(resultsEl, nextResultMarkup\)/);
 assert.match(app,/reconcileResultMarkup\(resultsEl, renderSemanticSearchLoading/);
 assert.match(app,/boundResultActions\.has\(button\)/);
 assert.match(reconcile,/rendered.get\(previous\) === signature/);
 assert.match(reconcile,/duplicates/);
});
test("editorial layer preserves action identities and reduced motion",()=>{
 const app=read("js/app.js"),css=read("css/result-card-editorial.css"),html=read("index.html");
 assert.ok(html.indexOf("result-card-editorial.css")>html.indexOf("result-access-green.css"));
 for(const kind of ["record","atlas","external","doi","dialnet"])assert.ok(app.includes('resultActionIcon("'+kind+'")'));
 assert.match(css,/prefers-reduced-motion/);
 assert.match(css,/min-height: 48px/);
 assert.match(css,/forced-colors/);
 assert.doesNotMatch(css,/--dialnet-red:|--result-access-green:/);
});
