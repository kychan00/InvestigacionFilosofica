import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("mobile ornaments are paint-only and scoped away from forced colors and desktop",()=>{
 const css=read("css/result-card-editorial.css");
 const block=css.slice(css.indexOf("/* Mobile illuminated folios."));
 assert.match(block,/@media \(max-width: 800px\) and \(forced-colors: none\)/);
 for(const theme of ["territory","marginalia","observatory"])assert.ok(block.includes('data-corpus-shell="'+theme+'"'));
 assert.match(block,/pointer-events: none/);
 assert.match(block,/-webkit-mask:/);
 assert.doesNotMatch(block,/(?:^|[;{]\s*)(?:min-height|grid-template-columns|padding|margin|z-index|position|overflow|animation)\s*:/m);
 assert.doesNotMatch(block,/https?:\/\/(?!www\.w3\.org)/);
 const index=read("index.html");
 assert.match(index,/result-card-editorial\.css\?v=20261130-mobile-baroque-v3/);
});
