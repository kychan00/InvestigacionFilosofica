// Optional editorial scaffolds; no fabricated sources, claims or mandatory fields.
const define=(id,label,description,sections)=>Object.freeze({id,label,description,sections:Object.freeze(sections)});
export const PAGE_TEMPLATES=Object.freeze([
  define("free","Página libre","Comience sin estructura predefinida.",[]),
  define("protocol","Protocolo de investigación","Organice su problema y enfoque; todas las secciones son opcionales.",["Objeto de estudio","Problemática","Problema y pregunta","Justificación","Objetivos","Metodología","Delimitación"]),
  define("reading","Ficha de lectura","Distinga la exposición del autor de su propia reflexión.",["Edición consultada","Pregunta y tesis del autor","Argumentos y conceptos","Citas y localizadores","Reflexiones y objeciones"]),
  define("essay","Ensayo","Organice una exposición abierta a revisión.",["Introducción","Desarrollo","Objeciones y respuestas","Conclusión provisional","Referencias"]),
  define("state-of-art","Estado de la cuestión","Compare posiciones y problemas sin imponer una síntesis.",["Pregunta y alcance","Fuentes consultadas","Posiciones y debates","Problemas abiertos","Referencias"])
]);
export const PAGE_ICONS=Object.freeze([
  Object.freeze({id:"page",label:"Página",glyph:"▤"}),
  Object.freeze({id:"book",label:"Libro",glyph:"▣"}),
  Object.freeze({id:"idea",label:"Idea",glyph:"✦"}),
  Object.freeze({id:"question",label:"Pregunta",glyph:"?"}),
  Object.freeze({id:"argument",label:"Argumento",glyph:"§"}),
  Object.freeze({id:"folder",label:"Archivo",glyph:"▧"})
]);
export function pageTemplate(id="free"){
  const t=PAGE_TEMPLATES.find(t=>t.id===id);
  if(!t)throw new TypeError("Plantilla no disponible.");
  return t;
}
export function pageIcon(id="page"){
  const icon=PAGE_ICONS.find(i=>i.id===id);
  if(!icon)throw new TypeError("Icono no disponible.");
  return icon;
}
// A fresh outline on creation only; editor will allocate actual blocks in phase 03.
export function templateOutline(id="free"){return [...pageTemplate(id).sections];}
