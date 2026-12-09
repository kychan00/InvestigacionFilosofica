import {createButton} from "../../shared/ui/button.js";
import {createScopeLifecycle} from "../../shared/lifecycle/scope.js";
import {renderNoteAtlasGraph} from "../../research-notes-atlas-graph.js";
import {createNotesBoardView} from "../../research-notes-board-view.js";
import {RELATION_TYPES} from "../../research-notes-atlas-model.js";
import {atlasNodeKey} from "../application/atlas-board-projection.js";
import {clearRetiredReadingContent as scrub} from "./reading-private-dom.js";

const labels={note:"Nota",concept:"Concepto",problem:"Problema",position:"Posición",argument:"Argumento",objection:"Objeción",response:"Respuesta",workProject:"Obra del proyecto",workLibrary:"Biblioteca privada"};
const predicates={supports:"Apoya",objects_to:"Objeta",responds_to:"Responde a",qualifies:"Matiza",reframes:"Reformula",transforms:"Transforma",presupposes:"Presupone",opens_problem:"Abre problema",exemplifies:"Ejemplifica",compares:"Compara"};
const titleOf=n=>n?.title?.trim()||"Sin formulación registrada";
const kindOf=n=>labels[n.argumentKind??n.ref.kind];
const labelOf=n=>kindOf(n)+" · "+titleOf(n);
export function createAtlasBoardView({graph,readProject,readProjection,notes,canAct,onConsult},doc=globalThis.document){
 if(graph?.identity?.synthetic!==true)throw TypeError("Atlas sintético requerido.");
 const life=createScopeLifecycle();let dynamic=createScopeLifecycle(),disposed=false,mode=null,current=null,composing=false;
 const E=(tag,cls,text)=>{const n=doc.createElement(tag);n.className=cls||"";if(text!=null)n.textContent=text;return n;};
 const btn=(label,action,owner=life)=>{const b=createButton({label,onPress:action},doc);owner.addCleanup(()=>b.destroy());return b.element;};
 const section=E("section","if-ws-protocol-view if-ws-atlas-board");section.setAttribute("aria-label","Atlas y Tabloide");
 const status=E("p");status.setAttribute("role","status");
 const controls=E("div","if-ws-reading-actions");
 const atlasButton=btn("Abrir Atlas",()=>switchMode("atlas")),boardButton=btn("Abrir Tabloide",()=>switchMode("board")),closeButton=btn("Cerrar vista gráfica",()=>switchMode(null));
 controls.append(atlasButton,boardButton,closeButton);
 const atlasPanel=E("div","note-atlas-panel"),graphBox=E("div","note-atlas-graph");
 graphBox.tabIndex=0;graphBox.setAttribute("aria-label","Constelación gráfica desplazable");
 const list=E("div","note-atlas-list"),records=E("details","note-atlas-details");
 const relations=E("div","note-atlas-list");
 const form=E("div","note-atlas-form"),from=E("select","if-ui-input"),to=E("select","if-ui-input"),type=E("select","if-ui-input"),description=E("textarea","if-ui-input");
 const field=(label,input)=>{const n=E("label","",label);input.setAttribute("aria-label",label);n.append(input);return n;};
 for(const [value,label] of Object.entries(RELATION_TYPES)){const o=E("option","",label);o.value=value;type.append(o);}
 description.maxLength=500;description.rows=2;
 const connect=btn("Crear conexión propia",()=>change(()=>graph.connectNotes({expectedRevision:current.revision,fromId:from.value,toId:to.value,type:type.value,description:description.value}),"Conexión manual creada.",()=>{description.value="";from.value="";to.value="";connect.focus();}));
 form.append(E("h4","","Conexión entre notas"),field("Desde nota",from),field("Hacia nota",to),field("Tipo de conexión",type),field("Descripción de conexión",description),connect);
 life.listen(description,"compositionstart",()=>{composing=true;});life.listen(description,"compositionend",()=>{composing=false;});
 atlasPanel.append(E("p","note-atlas-legend","Trazo discontinuo: afinidad léxica sugerida. Flecha: relación argumental dirigida. La similitud no prueba influencia histórica."),graphBox,form);
 const boardPanel=E("div","research-notes-board"),toolbar=E("div","board-toolbar"),zoom=E("output"),boardStatus=E("p"),viewport=E("div","board-viewport"),sizer=E("div","board-sizer"),world=E("div","board-world");
 zoom.dataset.boardZoom="";boardStatus.dataset.boardStatus="";boardStatus.setAttribute("role","status");
 viewport.dataset.boardViewport="";viewport.tabIndex=0;viewport.setAttribute("aria-label","Tabloide desplazable");sizer.dataset.boardSizer="";world.dataset.boardWorld="";
 for(const [key,label] of [["Minus","Alejar"],["Plus","Acercar"],["Reset","Restablecer vista"],["Fit","Ajustar al tablero"]]){const b=E("button","if-ui-button if-ui-button--secondary",label);b.type="button";b.dataset["board"+key]="";toolbar.append(b);}
 toolbar.append(zoom);viewport.append(sizer);sizer.append(world);boardPanel.append(toolbar,boardStatus,viewport,E("p","board-help","Mueva las notas con el asa o las flechas del teclado. Los demás registros se consultan sin editar su posición."));
 list.append(records,relations);section.append(E("h2","","Atlas y Tabloide"),E("p","if-ws-kicker","Datos ficticios · consulta gráfica del cuaderno y registros académicos."),controls,status,atlasPanel,boardPanel,list);
 const board=createNotesBoardView({panel:boardPanel,subscribeBoard:()=>()=>{},canInteract:allowed,
  savePosition(uid,projectId,id,p){const n=current.board.nodes.find(n=>atlasNodeKey(n.ref)===id);if(!n||n.ref.kind!=="note"||uid!==graph.identity.uid||projectId!==graph.identity.scope.projectId)throw Error("Posición fuera del ámbito.");graph.moveNote({expectedRevision:current.revision,id:n.ref.id,position:p});},
  onPositionSaved:()=>refresh(),onRetire:scrub,
  onOpen(n,opener){inspect(n.ref,opener);}
 });
 board.setScope({uid:graph.identity.uid,projectId:graph.identity.scope.projectId});
 function allowed(){return !disposed&&!composing&&canAct();}
 function inspect(ref,opener){if(allowed())onConsult(ref,opener);}
 function setOptions(select,ns){
  const previous=select.value;for(const child of select.children)scrub(child);select.replaceChildren();
  for(const [value,label] of [["","Seleccione una nota"],...ns.map(n=>[n.ref.id,titleOf(n)])]){const o=E("option","",label);o.value=value;select.append(o);}
  select.value=ns.some(n=>n.ref.id===previous)?previous:"";
 }
 function clearDynamic(){for(const n of [graphBox,records,relations])for(const child of n.children)scrub(child);dynamic.dispose();dynamic=createScopeLifecycle();for(const n of [graphBox,records,relations])n.replaceChildren();}
 function refresh(){
  if(disposed||!mode||composing)return;
  try{
   current=graph.view(readProject());clearDynamic();
   const data=current[mode],byKey=new Map(data.nodes.map(n=>[atlasNodeKey(n.ref),n]));
   const edges=data.edges.filter(l=>mode==="atlas"||[l.from,l.to].every(r=>r.kind!=="note"||notes.find(n=>n.id===r.id)?.includeInAtlas!==false));
   if(mode==="atlas"){
    const legacy=current.atlas.legacy;
    const groups=legacy.groups.map(g=>({...g,notes:g.notes.map(n=>({...n,id:atlasNodeKey({kind:"note",...graph.identity.scope,id:n.id})}))}));
    const extras=data.nodes.filter(n=>n.ref.kind!=="note");
    if(extras.length)groups.push({label:"Registros académicos",provenance:false,notes:extras.map(n=>({id:atlasNodeKey(n.ref),title:titleOf(n),source:{authors:[{name:kindOf(n)}]}}))});
    const mapped=edges.map(l=>({fromId:atlasNodeKey(l.from),toId:atlasNodeKey(l.to),type:l.legacyType,direction:l.direction,status:l.status}));
    renderNoteAtlasGraph(graphBox,{graphLabel:"Constelación de registros y fuentes; utilice el listado para abrir registros.",groups,manual:mapped.filter(l=>l.status==="accepted"),suggested:mapped.filter(l=>l.status==="suggested")});
    const noteNodes=data.nodes.filter(n=>n.ref.kind==="note");setOptions(from,noteNodes);setOptions(to,noteNodes);
   }else{
    const p=readProjection();
    const rows=data.nodes.map(n=>{
     const item=p.resolve(n.ref),raw=n.ref.kind==="note"?notes.find(r=>r.id===n.ref.id):null;
     return {id:atlasNodeKey(n.ref),ref:n.ref,type:raw?.type??n.argumentKind??n.ref.kind,title:titleOf(n),body:item?.body??titleOf(n),source:raw?.source??{},locator:item?.locator,includeInAtlas:raw?.includeInAtlas!==false,movable:!!raw};
    });
    board.setSnapshot(rows,edges.map(l=>({fromId:atlasNodeKey(l.from),toId:atlasNodeKey(l.to),type:l.legacyType,direction:l.direction})),new Map(data.positions.map(p=>[p.key,p.position])));
   }
   const summary=E("summary","","Consultar registros ("+data.nodes.length+")");records.append(summary);
   for(const n of data.nodes)records.append(btn(labelOf(n),e=>inspect(n.ref,e.currentTarget),dynamic));
   for(const l of edges){
    const card=E("article","note-atlas-relation");card.dataset.relationStatus=l.status;card.dataset.relationOrigin=l.origin;
    const label=l.vocabulary==="academic"?predicates[l.predicate]:RELATION_TYPES[l.legacyType];
    const provenance=l.status==="suggested"?"Sugerida":l.origin==="suggested"?"Aceptada desde sugerencia":"Manual";
    card.append(E("strong","",label+" · "+provenance),E("p","",titleOf(byKey.get(atlasNodeKey(l.from)))+(l.direction==="directed"?" → ":" — ")+titleOf(byKey.get(atlasNodeKey(l.to)))));
    if(l.description)card.append(E("p","",l.description));
    const terms=l.terms??l.suggestion?.terms;if(terms)card.append(E("small","","Términos compartidos: "+terms.join(", ")+" · no constituyen evidencia histórica."));
    for(const item of l.evidence??[]){const p=readProjection().resolve(item.ref);card.append(E("small","","Evidencia declarada: "+(p?.title||p?.source?.title||"Referencia no disponible")));}
    if(l.status==="suggested")card.append(btn("Aceptar afinidad",()=>change(()=>graph.acceptSuggestion({expectedRevision:current.revision,id:l.id}),"Afinidad aceptada.",()=>atlasButton.focus()),dynamic));
    relations.append(card);
   }
   status.textContent=data.nodes.length+" registros · "+edges.length+" conexiones.";
  }catch{clearDynamic();current=null;board.setSnapshot([],[],new Map());status.textContent="La consulta gráfica no está disponible.";}
 }
 function change(operation,message,after){
  if(!allowed()||!current)return;
  try{operation();refresh();if(current){status.textContent=message;after?.();}}catch{status.textContent="No se pudo cambiar la relación. Revise las notas seleccionadas y vuelva a consultar.";}
 }
 function switchMode(next){
  if(!allowed())return;
  board.hide();mode=next;atlasPanel.hidden=mode!=="atlas";boardPanel.hidden=mode!=="board";list.hidden=!mode;closeButton.hidden=!mode;
  atlasButton.setAttribute("aria-pressed",String(mode==="atlas"));boardButton.setAttribute("aria-pressed",String(mode==="board"));
  if(!mode){clearDynamic();current=null;status.textContent="";return;}
  refresh();if(mode==="board")board.show();
 }
 atlasButton.setAttribute("aria-pressed","false");boardButton.setAttribute("aria-pressed","false");atlasPanel.hidden=boardPanel.hidden=list.hidden=closeButton.hidden=true;
 return Object.freeze({element:section,refresh,get hasPending(){return composing;},destroy(){if(disposed)return;disposed=true;try{board.clear();clearDynamic();dynamic.dispose();}finally{scrub(section);life.dispose();section.replaceChildren();section.remove();current=null;}}});
}
