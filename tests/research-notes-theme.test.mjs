import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("notebook uses scoped theme tokens and preserves all four profile styles",()=>{
 const css=read("css/research-notes.css");
 for(const shell of ["territory","marginalia","observatory"]){
   assert.ok(css.includes('data-profile-shell="'+shell+'"'));
   assert.ok(css.includes('html[data-theme="dark"] .profile-page[data-profile-shell="'+shell+'"]'));
 }
 for(const token of ["--note-paper","--note-ink","--note-map","--note-kind","--note-contrast".replace("contrast","on-accent")])assert.ok(css.includes(token));
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.match(css,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(css,/\.notes-editor\{order:-1/);
});
test("browser theme matrix covers mobile, tablet portrait and landscape, desktop and two color modes",()=>{
 const smoke=read("scripts/qa/research-notes-theme-smoke.mjs");
 const matrix=smoke.match(/for\s*\(const\s*\[width,height\]\s*of\s*(\[\[[\d\s,\[\]]+\]\])\s*\)/);
 assert.ok(matrix,"The browser matrix must declare explicit viewport dimensions");
 const viewports=JSON.parse(matrix[1]);
 for(const [width,height] of [[320,900],[390,900],[768,1024],[834,1194],[1024,768],[1194,834],[1440,900]]){
   assert.ok(viewports.some(([w,h])=>w===width&&h===height),"Missing viewport "+width+"×"+height);
 }
 assert.match(smoke,/setViewportSize\(\{width,height\}\)/);
 assert.ok(smoke.includes('["default","territory","marginalia","observatory"]'));
 assert.ok(smoke.includes('["light","dark"]'));
 assert.match(read(".github/workflows/mobile-ui-regression.yml"),/node scripts\/qa\/research-notes-theme-smoke.mjs/);
});
