import { createWorkspaceShell } from "/js/workspace/features/shell.js";
const fixture={synthetic:true,projects:[
  {id:"demo-art",title:"Arte y sociedad",description:"Investigar la relación entre autonomía estética y mediación social.",documentTitle:"Autonomía estética",documentText:"Este texto ficticio introduce una pregunta de investigación sobre la relación entre la forma artística y su contexto social. No constituye una cita ni una interpretación atribuida a un autor."},
  {id:"demo-ethics",title:"Ética y acción",description:"Explorar las decisiones prácticas y sus circunstancias.",documentTitle:"La deliberación práctica",documentText:"Ejemplo sintético de un documento sobre la deliberación y la acción."}
],sources:[
  {id:"demo-source",projectId:"demo-art",title:"Fuente de ejemplo",subtitle:"Registro bibliográfico ficticio",summary:"Material para explorar las modalidades de consulta.",text:"Ficha sintética. No corresponde a una obra publicada ni a una referencia verificable."}
],notes:[
  {id:"demo-note",projectId:"demo-art",title:"Nota de lectura",subtitle:"Reflexión ficticia",summary:"Una nota de ejemplo sobre la mediación social.",text:"Distinguir la evidencia textual de nuestra interpretación. Esta nota no se guarda.",revision:1,citations:[
    {id:"demo-citation",synthetic:true,literal:"Fragmento inventado exclusivamente para probar la captura de citas.",sourceRef:{kind:"workProject",scopeKind:"project",projectId:"demo-art",id:"demo-source"},edition:{title:"Edición ficticia de laboratorio"},locator:{kind:"page",value:"7"}}
  ]}
]};
const shell=createWorkspaceShell({enabled:true,fixture});
document.getElementById("shell-mount").appendChild(shell.element);
shell.mount();
window.addEventListener("pagehide",()=>shell.destroy(),{once:true});
