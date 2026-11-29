import {writeFile} from "node:fs/promises";
import {notebookXlsx} from "../../../js/research-notes-export.js";
const source={workId:"w",title:"Arte y sociedad",authors:[{name:"Ana García"}],year:2026,type:"journal-article",journal:"Revista"};
const notes=[{id:"n",source,type:"quote",title:"Cita",body:"=SUM(1,2)\n<texto> & filosofía",locator:{type:"page",value:"45"},bibliography:{authors:"García, A."}},{id:"p",source:{...source,workId:"retirada"},type:"reflection",body:"Reflexión propia"}];
const blob=notebookXlsx({projectTitle:"Teoría Crítica",scopeLabel:"Proyecto completo",notes,works:[{id:"w"}],collections:[]});
await writeFile(process.argv[2],new Uint8Array(await blob.arrayBuffer()));
