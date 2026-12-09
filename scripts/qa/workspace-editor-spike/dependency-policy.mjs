// Offline review of a resolved npm lock. Not an advisory scanner or license approval.
const exact=/^\d+\.\d+\.\d+$/;
const integrity=/^sha512-[A-Za-z0-9+/]{86}==$/;
const allowedLicenses=new Set(["MIT","BSD-2-Clause","BSD-3-Clause","ISC","Apache-2.0"]);
const singleton=new Set(["@tiptap/core","@tiptap/pm","prosemirror-model","prosemirror-state","prosemirror-view","prosemirror-transform"]);
const pkgName=path=>path.split("node_modules/").at(-1);
export function reviewLock(manifest,lock){
  const errors=[],review=[],inventory=[],copies=new Map();
  if(lock?.lockfileVersion!==3||!lock.packages||!lock.packages[""])return {errors:["Se requiere package-lock v3 con inventario packages."],review,inventory,readyForManualReview:false};
  const direct={...manifest.dependencies,...manifest.devDependencies};
  const root=lock.packages[""],rootDirect={...root.dependencies,...root.devDependencies};
  if(JSON.stringify(Object.entries(direct).sort())!==JSON.stringify(Object.entries(rootDirect).sort()))errors.push("El manifiesto y el lock no coinciden.");
  for(const [name,version] of Object.entries(direct)){
    if(!exact.test(version)||lock.packages["node_modules/"+name]?.version!==version)errors.push("Dependencia directa sin pin exacto o resolución distinta: "+name);
  }
  for(const [path,p] of Object.entries(lock.packages)){
    if(!path)continue;
    const name=pkgName(path);
    if(!/^node_modules\/(?:@[^/]+\/)?[^/]+(?:\/node_modules\/(?:@[^/]+\/)?[^/]+)*$/.test(path)||p.link||p.name&&p.name!==name)errors.push("Ruta, alias o enlace no admitido: "+path);
    if(!exact.test(p.version??""))errors.push("Versión no estable: "+path);
    try{const u=new URL(p.resolved);if(u.protocol!=="https:"||u.hostname!=="registry.npmjs.org"||u.port||u.username||u.password||u.search||u.hash||!u.pathname.endsWith(".tgz"))throw Error();}
    catch{errors.push("Origen distinto del registro npm HTTPS: "+path);}
    if(!integrity.test(p.integrity??""))errors.push("Integridad SHA-512 ausente o inválida: "+path);
    if(!allowedLicenses.has(p.license))review.push("Revisar licencia declarada ("+(p.license??"ausente")+"): "+path);
    if(p.hasInstallScript)review.push("Revisar script de instalación antes de habilitarlo: "+path);
    if(p.inBundle)review.push("Revisar dependencias empaquetadas: "+path);
    if(singleton.has(name)){const paths=copies.get(name)??[];paths.push(path);copies.set(name,paths);}
    if(name==="react"||name==="react-dom"||name.startsWith("@tiptap-pro/")||name==="@tiptap/react"||name==="@tiptap/vue-3")errors.push("Dependencia no autorizada por la arquitectura: "+path);
    inventory.push({name,path,version:p.version??null,license:p.license??null,integrity:p.integrity??null,resolved:p.resolved??null,optional:!!p.optional,dev:!!p.dev,installScript:!!p.hasInstallScript});
  }
  for(const [name,paths] of copies)if(paths.length>1)errors.push("Múltiples instancias físicas de "+name+": "+paths.join(", "));
  for(const name of singleton)if(!copies.has(name))errors.push("Módulo central no resuelto: "+name);
  return {errors,review,inventory,readyForManualReview:errors.length===0};
}
