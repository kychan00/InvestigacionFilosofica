// Explicit manual invocation. Fresh browser context, loopback-only
// synthetic data, no Firebase and no external requests.
import assert from "node:assert/strict";
import {build} from "esbuild";
import {once} from "node:events";
import {createServer} from "node:http";
import {createRequire} from "node:module";
import {mkdir,writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import path from "node:path";
import os from "node:os";
const here=new URL(".",import.meta.url),engine=process.env.WORKSPACE_BROWSER??"chromium";
assert.ok(["chromium","webkit"].includes(engine));
const require=createRequire(process.env.WORKSPACE_PLAYWRIGHT_ROOT?path.resolve(process.env.WORKSPACE_PLAYWRIGHT_ROOT,"package.json"):import.meta.url);
const bundle=await build({absWorkingDir:fileURLToPath(here),entryPoints:["local-journal-indexeddb-client.mjs"],bundle:true,format:"esm",platform:"browser",write:false});
const server=createServer((req,res)=>{
 res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");
 res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; connect-src 'none'; base-uri 'none'; frame-ancestors 'none'");
 if(req.method!=="GET"||req.headers.host!=="127.0.0.1:"+server.address()?.port){res.writeHead(403);res.end();return;}
 if(req.url==="/"){res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});res.end('<!doctype html><html lang="es"><meta charset="utf-8"><title>Benchmark local</title><script type="module" src="/bench.js"></script></html>');return;}
 if(req.url==="/bench.js"){res.writeHead(200,{"Content-Type":"text/javascript; charset=utf-8"});res.end(bundle.outputFiles[0].contents);return;}
 res.writeHead(404);res.end();
});
server.listen(0,"127.0.0.1");await once(server,"listening");
const base="http://127.0.0.1:"+server.address().port;
let browser,context;
try{
 browser=await require("playwright")[engine].launch({headless:true});context=await browser.newContext();
 const page=await context.newPage(),errors=[],outbound=[];
 page.on("pageerror",e=>errors.push(e.message));await page.route("**/*",route=>{if(!route.request().url().startsWith(base+"/")){outbound.push(route.request().url());return route.abort();}return route.continue();});
 await page.goto(base+"/");await page.waitForFunction(()=>typeof globalThis.runJournalBenchmark==="function");
 const measured=await page.evaluate(()=>globalThis.runJournalBenchmark());
 assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
 const report={engine,browserVersion:browser.version(),node:process.version,platform:os.platform(),arch:os.arch(),cpu:os.cpus()[0]?.model??"unknown",...measured,errors,outbound};
 await mkdir(new URL(".output/",here),{recursive:true});await writeFile(new URL(".output/local-journal-indexeddb-"+engine+".json",here),JSON.stringify(report,null,2)+"\n");console.log(JSON.stringify(report,null,2));
}finally{await context?.close();await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
