// Manual final-gate harness. Does not run from CI or product runtime.
import {build} from "esbuild";
import {gzipSync,brotliCompressSync} from "node:zlib";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {isDeepStrictEqual} from "node:util";
import {createBlockDocument} from "../../../js/workspace/domain/block-document.js";
import {createRichProjection} from "../../../js/workspace/application/rich-editor-projection.js";
import {populateFixture} from "./fixture.mjs";
const cwd=fileURLToPath(new URL(".",import.meta.url));
const lock=JSON.parse(await readFile(new URL("package-lock.json",import.meta.url),"utf8"));
const packages=Object.entries(lock.packages??{}).filter(([name])=>name).map(([name,p])=>({name,version:p.version,license:p.license??null,integrity:p.integrity??null}));
const model=populateFixture(createBlockDocument({pageId:"spike-page",scope:{scopeKind:"project",projectId:"spike-project"}}));
const projection=createRichProjection(model),json=projection.json;
const report={budgetGzipBytes:300*1024,packages,results:[],gate:"NOT_APPROVED"};
for(const name of ["prosemirror","tiptap"]){
 const {roundTrip}=await import("./"+name+".mjs");
 const out=roundTrip(json),proposed=projection.read(out);
 const exact=proposed.every((p,i)=>isDeepStrictEqual(p.payload,model.active()[i].payload));
 const built=await build({absWorkingDir:cwd,entryPoints:[name+".mjs"],bundle:true,format:"esm",platform:"browser",minify:true,write:false,metafile:true,legalComments:"inline"});
 const bytes=built.outputFiles[0].contents,gzipBytes=gzipSync(bytes).length;
 report.results.push({name,roundTripExact:exact,rawBytes:bytes.length,gzipBytes,brotliBytes:brotliCompressSync(bytes).length,withinBudget:gzipBytes<=report.budgetGzipBytes,inputs:Object.keys(built.metafile.inputs)});
}
await mkdir(new URL(".output/",import.meta.url),{recursive:true});
await writeFile(new URL(".output/report.json",import.meta.url),JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify(report.results,null,2));
if(report.results.some(r=>!r.roundTripExact||!r.withinBudget))process.exitCode=1;
