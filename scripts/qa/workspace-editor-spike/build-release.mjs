import {build} from "esbuild";
import {mkdir,writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
const directory=new URL("../../../vendor/workspace/",import.meta.url);
await mkdir(directory,{recursive:true});
const result=await build({absWorkingDir:fileURLToPath(new URL("./",import.meta.url)),entryPoints:["editor-ui.mjs"],bundle:true,format:"esm",platform:"browser",target:["es2022"],minify:true,legalComments:"eof",write:false,metafile:true});
if(result.outputFiles.length!==1||result.outputFiles[0].contents.length>2*1024*1024)throw Error("Workspace editor bundle exceeds release limit");
await writeFile(new URL("editor-v1.js",directory),result.outputFiles[0].contents);
await writeFile(new URL("editor-v1.meta.json",directory),JSON.stringify(result.metafile,null,2)+"\n");
