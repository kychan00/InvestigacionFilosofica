// Deferred manual benchmark. Browser input-to-next-frame latency, not a network benchmark.
import assert from "node:assert/strict";
import {once} from "node:events";
import {createRequire} from "node:module";
import {mkdir,writeFile} from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {createRichLabServer} from "./lab-server.mjs";
const require=createRequire(process.env.WORKSPACE_PLAYWRIGHT_ROOT?path.resolve(process.env.WORKSPACE_PLAYWRIGHT_ROOT,"package.json"):import.meta.url);
const {chromium,webkit}=require("playwright"),engine=process.env.WORKSPACE_BROWSER??"chromium";
if(!["chromium","webkit"].includes(engine))throw new Error("Unsupported engine");
const server=await createRichLabServer();server.listen(0,"127.0.0.1");await once(server,"listening");
const base="http://127.0.0.1:"+server.address().port;
let browser,context;
try{
 browser=await ({chromium,webkit}[engine]).launch({headless:true});
 context=await browser.newContext({viewport:{width:1440,height:900}});
 const page=await context.newPage(),errors=[],external=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",route=>{if(!route.request().url().startsWith(base+"/")){external.push(route.request().url());return route.abort();}return route.continue();});
 const start=Date.now();await page.goto(base+"/performance");
 const editor=page.locator(".if-ws-rich-document .tiptap");await editor.waitFor();
 const mountWallMs=Date.now()-start;
 assert.equal(await editor.locator(":scope > *").count(),150);
 const original=await editor.elementHandle(),first=await editor.locator(":scope > *").first().elementHandle(),last=await editor.locator(":scope > *").last().elementHandle();
 const target=editor.locator("p").filter({hasText:"Bloque sintético 83 ·"});await target.click();await page.keyboard.press("End");
 const before=await target.textContent();
 await editor.evaluate(node=>{
   const samples=[];
   // Test-only data; no content copied or transmitted.
   window.__ifPerfSamples=samples;
   node.addEventListener("beforeinput",()=>{const t=performance.now();requestAnimationFrame(()=>samples.push(performance.now()-t));});
 });
 for(let i=0;i<40;i++){
   await page.keyboard.insertText("x");
   await page.waitForFunction(n=>window.__ifPerfSamples.length>=n,i+1);
 }
 const values=await page.evaluate(()=>window.__ifPerfSamples.slice(0,40));
 const sorted=[...values].sort((a,b)=>a-b),percentile=p=>sorted[Math.ceil(sorted.length*p)-1];
 const sameEditor=await editor.evaluate((node,old)=>node===old,original);
 const unchangedEndpoints=await editor.evaluate((node,ends)=>node.firstElementChild===ends[0]&&node.lastElementChild===ends[1],[first,last]);
 assert.equal(await target.textContent(),before+"x".repeat(40));
 assert.equal(await editor.locator(":scope > *").count(),150);
 assert.equal(sameEditor,true);assert.equal(unchangedEndpoints,true);
 for(let i=0;i<40;i++)await page.keyboard.press("ControlOrMeta+z");
 assert.equal(await target.textContent(),before);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 const report={engine,browserVersion:browser.version(),node:process.version,platform:os.platform(),arch:os.arch(),cpu:os.cpus()[0]?.model??"unknown",blocks:150,samplesMs:values,mountWallMs,p50Ms:percentile(.5),p95Ms:percentile(.95),maxMs:sorted.at(-1),sameEditor,unchangedEndpoints,errors,external,thresholdsProvisional:{p95Ms:50,maxMs:150},gate:"NOT_APPROVED"};
 await mkdir(new URL(".output/",import.meta.url),{recursive:true});
 await writeFile(new URL(".output/performance-"+engine+".json",import.meta.url),JSON.stringify(report,null,2)+"\n");
 console.log(JSON.stringify(report,null,2));
 if(report.p95Ms>50||report.maxMs>150)process.exitCode=1;
 await original.dispose();await first.dispose();await last.dispose();
}finally{await context?.close();await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
