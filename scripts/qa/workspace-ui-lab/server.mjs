import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const lab = "scripts/qa/workspace-ui-lab/";
const routes = new Map([
  ["/lab-client.js", lab + "client.mjs"],
  ["/lab.css", lab + "lab.css"],
  ["/shell-client.js", lab + "shell-client.mjs"],
  ["/profile-client.js", lab + "profile-client.mjs"],
  ["/vendor/workspace/editor-v1.js","vendor/workspace/editor-v1.js"],
  ["/css/workspace/editor.css","css/workspace/editor.css"],
  ...["features/profile-shell","application/profile-research-composition","application/profile-research-reader","application/profile-workspace-lifetime","features/persistent-pages","application/block-save-controller","application/workspace-repository-contract"].map(n=>["/js/workspace/"+n+".js","js/workspace/"+n+".js"]),
  ["/js/research-notes-model.js","js/research-notes-model.js"],
  ["/shell-fixture.js", lab + "shell-fixture.mjs"],
  ["/js/workspace/features/shell.js","js/workspace/features/shell.js"],
  ["/js/workspace/features/pages.js","js/workspace/features/pages.js"],
  ["/js/workspace/domain/page-tree.js","js/workspace/domain/page-tree.js"],
  ...["domain/block-schema","domain/notebook-citation-evidence","application/notebook-citation-details","domain/block-document","domain/text-ranges","application/page-documents","components/block-preview","components/native-block-editor","application/native-editor-session","application/local-reference-catalog","components/reference-picker","components/page-editor-switcher"].map(n=>["/js/workspace/"+n+".js","js/workspace/"+n+".js"]),
  ["/js/workspace/domain/page-templates.js","js/workspace/domain/page-templates.js"],
  ["/js/workspace/application/page-recents.js","js/workspace/application/page-recents.js"],
  ["/js/shared/ui/page-tree.js","js/shared/ui/page-tree.js"],
  ["/js/workspace/navigation/shell-navigation.js","js/workspace/navigation/shell-navigation.js"],
  ["/css/workspace/shell.css","css/workspace/shell.css"],
  ...["tokens","components","surfaces","presentation"].map(n => ["/css/shared/"+n+".css","css/shared/"+n+".css"]),
  ...["dom/elements","lifecycle/scope","lifecycle/observe-width","ui/button","ui/panel","ui/field","ui/state-view","ui/overlay","ui/dialog","ui/drawer","ui/split-pane","ui/open-mode-menu","ui/presentation-policy","ui/presentation-host"].map(n => ["/js/shared/"+n+".js","js/shared/"+n+".js"]),
  ["/js/workspace/application/presentation-requests.js","js/workspace/application/presentation-requests.js"]
]);
const html = '<!doctype html><html lang="es" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Investigation UI Lab · local</title><link rel="stylesheet" href="/css/shared/tokens.css"><link rel="stylesheet" href="/css/shared/components.css"><link rel="stylesheet" href="/css/shared/surfaces.css"><link rel="stylesheet" href="/css/shared/presentation.css"><link rel="stylesheet" href="/lab.css"></head><body><main id="lab" class="if-ui-root" data-profile-shell="marginalia"><h1>Investigation UI Lab</h1><p>Laboratorio local con datos ficticios. No conectado a Firebase ni al motor bibliográfico.</p><div id="lab-controls"></div><div id="lab-stage"></div><div id="lab-results" role="status" aria-live="polite"></div></main><script type="module" src="/lab-client.js"></script></body></html>';

const shellHtml = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Mesa de trabajo · vista previa local</title><link rel="stylesheet" href="/css/shared/tokens.css"><link rel="stylesheet" href="/css/shared/components.css"><link rel="stylesheet" href="/css/shared/surfaces.css"><link rel="stylesheet" href="/css/shared/presentation.css"><link rel="stylesheet" href="/css/workspace/shell.css"><link rel="stylesheet" href="/lab.css"></head><body><div id="shell-mount"></div><script type="module" src="/shell-client.js"></script></body></html>';

const profileHtml = shellHtml.replace("Mesa de trabajo · vista previa local","Perfil candidato · laboratorio local").replace('<div id="shell-mount"></div>','<p>Consultas ficticias de prueba. Sin Firebase.</p><button id="switch-owner" type="button">Cambiar cuenta ficticia</button><button id="release-note" type="button">Liberar consulta pendiente</button><button id="retire-owner" type="button">Cerrar sesión ficticia</button><div id="shell-mount" style="max-width:800px;margin:auto;min-width:0"></div><p id="profile-status" role="status"></p>').replace("/shell-client.js","/profile-client.js");

export function createLabServer() {
  const server = createServer(async (req,res) => {
    res.setHeader("Cache-Control","no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    res.setHeader("Referrer-Policy","no-referrer");
    const respond = (code,body,type="text/plain; charset=utf-8") => {res.writeHead(code,{"Content-Type":type});res.end(body);};
    const port=server.address()?.port;
    if (req.headers.host !== "127.0.0.1:"+port) return respond(403,"Local host only");
    if (req.method !== "GET") return respond(405,"GET only");
    if (req.url === "/") return respond(200,html,"text/html; charset=utf-8");
    if (req.url === "/shell") return respond(200,shellHtml,"text/html; charset=utf-8");
    if (req.url === "/profile") return respond(200,profileHtml,"text/html; charset=utf-8");
    if (req.url === "/profile-rich") return respond(200,profileHtml.replace("</head>",'<link rel="stylesheet" href="/css/workspace/editor.css"></head>'),"text/html; charset=utf-8");
    // Versioned browser imports retain the allowlisted pathname.
    const relative=routes.get(new URL(req.url,"http://127.0.0.1").pathname);
    if (!relative) return respond(404,"Not in lab allowlist");
    try {
      const data=await readFile(path.join(root,relative));
      return respond(200,data,relative.endsWith(".css")?"text/css; charset=utf-8":"text/javascript; charset=utf-8");
    } catch { return respond(404,"Lab resource unavailable"); }
  });
  return server;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const port=Number(process.env.WORKSPACE_LAB_PORT||4179);
  if (!Number.isInteger(port)||port<1||port>65535) throw new Error("Invalid lab port");
  const server=createLabServer();
  server.listen(port,"127.0.0.1",()=>console.log("Investigation UI Lab: http://127.0.0.1:"+port+"/"));
}
