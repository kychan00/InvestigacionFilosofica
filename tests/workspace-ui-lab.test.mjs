import test from "node:test";
import assert from "node:assert/strict";
import { createWorkspaceShell } from "../js/workspace/features/shell.js";
import { createLabServer } from "../scripts/qa/workspace-ui-lab/server.mjs";
import { once } from "node:events";
import { request } from "node:http";

test("local lab serves generated document and only approved resources",async()=>{
  const server=createLabServer();
  server.listen(0,"127.0.0.1");await once(server,"listening");
  const base="http://127.0.0.1:"+server.address().port;
  try{
    const shell=await fetch(base+"/shell");
    assert.equal(shell.status,200);assert.match(await shell.text(),/shell-mount/);
    assert.equal((await fetch(base+"/js/workspace/features/shell.js")).status,200);
    const page=await fetch(base+"/");
    assert.equal(page.status,200);
    assert.match(await page.text(),/Laboratorio local con datos ficticios/);
    assert.match(page.headers.get("content-security-policy"),/default-src 'none'/);
    for(const route of ["/lab-client.js","/lab.css","/js/shared/ui/presentation-host.js","/js/shared/lifecycle/observe-width.js","/css/shared/tokens.css"]){
      assert.equal((await fetch(base+route)).status,200);
    }
    for(const route of ["/package.json","/perfil.html","/js/firebase-client.js","/data/index.json","/%2e%2e%2fpackage.json"]){
      assert.equal((await fetch(base+route)).status,404);
    }
    assert.equal((await fetch(base+"/",{method:"POST"})).status,405);
    const foreign=await new Promise((resolve,reject)=>{
      const req=request(base+"/",{headers:{Host:"external.example"}},res=>{res.resume();resolve(res.statusCode);});
      req.on("error",reject);req.end();
    });
    assert.equal(foreign,403);
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});

test("disabled workspace shell never touches fixture or editor and can be retired safely",()=>{
  let removals=0;
  const doc={createElement(tag){return {tagName:tag,className:"",textContent:"",children:[],ownerDocument:doc,
    appendChild(node){this.children.push(node);return node;},remove(){removals++;}};}};
  const forbidden=()=>{throw Error("Disabled shell accessed private fixture or editor");};
  const fixture=new Proxy({}, {get:forbidden});
  for(const options of [{fixture,richEditorFactory:forbidden},{enabled:false,fixture,richEditorFactory:forbidden}]){
    const shell=createWorkspaceShell(options,doc);
    assert.equal(shell.mount(),false);
    assert.equal(shell.element.children.length,1);
    assert.equal(shell.element.children[0].textContent,"La mesa de trabajo todavía no está habilitada.");
    shell.destroy();shell.destroy();
    assert.equal(shell.mount(),false);
  }
  // Native remove is harmless when detached. The disabled branch may call it
  // more than once; it must never start a mount or touch private dependencies.
  assert.equal(removals,4);
});
