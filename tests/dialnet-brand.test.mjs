import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
function luminance(hex){
 const rgb=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
 return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
}
test("Dialnet branding is scoped to result and detail actions, loaded after theme styles",()=>{
 const app=read("../js/app.js"),html=read("../index.html"),css=read("../css/dialnet-brand.css");
 assert.equal((app.match(/dialnet-brand-link/g)||[]).length,4);
 assert.match(app,/result-secondary-link result-dialnet-link dialnet-brand-link/);
 assert.match(app,/cinematic-action dialnet-brand-link/);
 assert.ok(html.indexOf("dialnet-brand.css")>html.indexOf("corpus-appearance-polish-marginalia.css"));
 assert.match(css,/data-theme="dark"/);
 assert.match(css,/forced-colors: active/);
 assert.match(css,/:focus-visible/);
});
test("muted Dialnet backgrounds meet AA contrast with their text in both modes",()=>{
 const css=read("../css/dialnet-brand.css");
 const ink=css.match(/--dialnet-ink:\s*(#[0-9a-f]{6})/i)[1];
 const colors=[...css.matchAll(/--dialnet-red(?:-hover)?:\s*(#[0-9a-f]{6})/gi)].map(x=>x[1]);
 assert.equal(colors.length,4);
 for(const bg of colors)assert.ok((luminance(ink)+.05)/(luminance(bg)+.05)>=4.5,bg);
});
