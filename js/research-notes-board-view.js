import { CARD_WIDTH,CARD_HEIGHT,boardPosition,boardZoom,zoomAnchor,layoutBoard,boardExtent } from "./research-notes-board-model.js";
let boardRenderSequence=0;
const labels={concept:"Concepto",problem:"Problema",position:"Posición",argument:"Argumento",objection:"Objeción",response:"Respuesta",workProject:"Obra del proyecto",workLibrary:"Biblioteca privada",reflection:"Nota personal",idea:"Idea clave",quote:"Cita textual",contradiction:"Contradicción",question:"Pregunta",connection:"Conexión"};
function el(tag,cls,content){const node=document.createElement(tag);node.className=cls||"";if(content!=null)node.textContent=content;return node;}
export function createNotesBoardView({panel,onOpen,subscribeBoard,savePosition,canInteract=()=>true,onPositionSaved=()=>{},onRetire=()=>{}}){
  const viewport=panel.querySelector("[data-board-viewport]"),sizer=panel.querySelector("[data-board-sizer]"),world=panel.querySelector("[data-board-world]");
  const status=panel.querySelector("[data-board-status]"),zoomLabel=panel.querySelector("[data-board-zoom]");
  let owner=null,unsubscribe=null,revision=0,active=false,loaded=false,failed=false;
  let manualLinks=[];
  let all=[],visible=[],saved=new Map(),pending=new Map(),positions=new Map(),zoom=1,drag=null,deferred=false;
  const pointers=new Map();let pan=null,pinch=null;
  function say(message){status.textContent=message;}
  function size(){
    const extent=boardExtent(positions);
    world.style.width=extent.width+"px";world.style.height=extent.height+"px";
    world.style.transform="scale("+zoom+")";
    sizer.style.width=extent.width*zoom+"px";sizer.style.height=extent.height*zoom+"px";
    zoomLabel.textContent=Math.round(zoom*100)+" %";
  }
  function setZoom(value,x=viewport.clientWidth/2,y=viewport.clientHeight/2){
    const next=boardZoom(value),offset=zoomAnchor({left:viewport.scrollLeft,top:viewport.scrollTop},{x,y},zoom,next);
    zoom=next;size();viewport.scrollLeft=offset.left;viewport.scrollTop=offset.top;
  }
  function clear(){
    if(unsubscribe)unsubscribe();unsubscribe=null;revision++;owner=null;active=false;loaded=false;failed=false;
    all=[];visible=[];manualLinks=[];saved.clear();pending.clear();positions.clear();drag=null;deferred=false;pointers.clear();pan=null;pinch=null;zoom=1;
    for(const child of world.children)onRetire(child);world.replaceChildren();size();viewport.scrollLeft=0;viewport.scrollTop=0;say("");
  }
  function setScope(scope){clear();owner=scope;}
  function show(){
    active=true;
    if(!owner)return;
    if(!unsubscribe){
      const token=revision;
      try{
        unsubscribe=subscribeBoard(owner.uid,owner.projectId,items=>{
          if(token!==revision)return;
          saved=items;loaded=true;failed=false;render();
        },()=>{if(token===revision){failed=true;loaded=false;render();}});
      }catch{failed=true;}
    }
    render();
  }
  function hide(){active=false;drag=null;deferred=false;pointers.clear();pan=null;pinch=null;}
  function setNotes(nextAll,nextVisible){all=nextAll;visible=nextVisible;if(active)render();}
  function setLinks(items){manualLinks=items;if(active)render();}
  function render(){
    if(!active)return;
    if(drag){deferred=true;return;}
    const focused=document.activeElement?.closest?.("[data-board-note]")?.dataset.boardNote;
    const focusedMove=document.activeElement?.matches?.("[data-board-move]");
    for(const child of world.children)onRetire(child);world.replaceChildren();
    if(!loaded){positions.clear();size();say(failed?"No se pudieron cargar posiciones privadas. Vuelva a abrir el proyecto.":"Cargando posiciones del tablero…");return;}
    const merged=new Map(saved);
    for(const [id,p] of pending)merged.set(id,p);
    try{positions=layoutBoard(all,merged);}catch{say("El tablero supera su capacidad. Use el archivo de notas.");return;}
    size();
    const edgeSvg=document.createElementNS("http://www.w3.org/2000/svg","svg");
    edgeSvg.setAttribute("class","board-link-layer");edgeSvg.setAttribute("width",world.style.width);edgeSvg.setAttribute("height",world.style.height);edgeSvg.setAttribute("aria-hidden","true");
    const markerId="note-board-arrow-"+(++boardRenderSequence);
    if(manualLinks.some(l=>l.direction==="directed")){const make=(tag)=>document.createElementNS("http://www.w3.org/2000/svg",tag),defs=make("defs"),marker=make("marker"),tip=make("path");for(const [k,v] of Object.entries({id:markerId,markerWidth:8,markerHeight:8,refX:7,refY:4,orient:"auto",markerUnits:"userSpaceOnUse"}))marker.setAttribute(k,v);tip.setAttribute("d","M0 0 L8 4 L0 8 Z");tip.setAttribute("fill","currentColor");marker.append(tip);defs.append(marker);edgeSvg.append(defs);}
    const shown=new Set(visible.filter(n=>n.includeInAtlas!==false).map(n=>n.id));
    for(const l of manualLinks){if(!shown.has(l.fromId)||!shown.has(l.toId))continue;const a=positions.get(l.fromId),b=positions.get(l.toId);if(!a||!b)continue;const line=document.createElementNS("http://www.w3.org/2000/svg","line");line.setAttribute("x1",a.x+CARD_WIDTH/2);line.setAttribute("y1",a.y+CARD_HEIGHT/2);let x=b.x+CARD_WIDTH/2,y=b.y+CARD_HEIGHT/2;if(l.direction==="directed"){const dx=a.x-b.x,dy=a.y-b.y,s=1/Math.max(Math.abs(dx)/(CARD_WIDTH/2),Math.abs(dy)/(CARD_HEIGHT/2),1);x+=dx*s;y+=dy*s;line.setAttribute("marker-end","url(#"+markerId+")");}line.setAttribute("x2",x);line.setAttribute("y2",y);line.setAttribute("class",l.type==="contradiction"?"is-contradiction":"");edgeSvg.append(line);}
    world.append(edgeSvg);
    size();say(visible.length+" tarjetas · arrastre el asa o use las flechas del teclado.");
    if(!visible.length){world.append(el("p","board-empty","No hay anotaciones para estos filtros."));return;}
    for(const n of visible){
      const p=positions.get(n.id);if(!p)continue;
      const card=el("article","board-note");card.dataset.boardNote=n.id;card.dataset.noteType=n.type;
      card.style.left=p.x+"px";card.style.top=p.y+"px";
      const head=el("div","board-note-head");
      const move=el("button","board-move","⠿");move.type="button";move.dataset.boardMove="";
      move.setAttribute("aria-label","Mover "+(n.title||labels[n.type]||"anotación")+" con flechas");
      move.title="Arrastrar o mover con las flechas";
      head.append(el("span","",labels[n.type]||"Anotación"));if(n.movable!==false)head.append(move);card.append(head);
      card.append(el("strong","board-note-title",n.title||"Sin título"));
      card.append(el(n.type==="quote"?"blockquote":"p","board-note-body",n.body));
      const source=n.source||{};
      card.append(el("small","board-note-source",[source.title,(source.authors||[]).map(a=>a.name).join("; "),source.year,n.locator?.value?((n.locator.type==="page"?"p. ":"")+n.locator.value):""].filter(Boolean).join(" · ")));
      const open=el("button","board-open",n.movable===false?"Abrir registro":"Abrir anotación");open.type="button";open.addEventListener("click",()=>{if(canInteract())onOpen(n,open);});card.append(open);
      move.addEventListener("pointerdown",event=>{
        if(!canInteract()||n.movable===false||drag||pending.has(n.id)||event.button!==0)return;
        event.preventDefault();event.stopPropagation();move.focus();move.setPointerCapture(event.pointerId);
        drag={id:n.id,pointer:event.pointerId,startX:event.clientX,startY:event.clientY,origin:{...positions.get(n.id)},card};
      });
      move.addEventListener("pointermove",event=>{
        if(drag?.pointer!==event.pointerId||drag.id!==n.id)return;
        const next=boardPosition({x:drag.origin.x+(event.clientX-drag.startX)/zoom,y:drag.origin.y+(event.clientY-drag.startY)/zoom});
        positions.set(n.id,next);card.style.left=next.x+"px";card.style.top=next.y+"px";size();
      });
      function finish(event,cancel){
        if(drag?.pointer!==event.pointerId||drag.id!==n.id)return;
        const previous=drag.origin,next=positions.get(n.id);drag=null;
        if(cancel||!canInteract()){positions.set(n.id,previous);render();return;}
        if(next.x!==previous.x||next.y!==previous.y)void persist(n.id,next);
        else if(deferred)render();
        deferred=false;
      }
      move.addEventListener("pointerup",e=>finish(e,false));
      move.addEventListener("pointercancel",e=>finish(e,true));
      move.addEventListener("lostpointercapture",e=>finish(e,true));
      move.addEventListener("keydown",event=>{
        const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
        if(!canInteract()||n.movable===false||!delta||pending.has(n.id))return;
        event.preventDefault();const old=positions.get(n.id),step=event.shiftKey?50:12;
        void persist(n.id,boardPosition({x:old.x+delta[0]*step,y:old.y+delta[1]*step}));
      });
      // Keep the handle focusable during the asynchronous write. Pointer and key
      // handlers already reject pending positions; aria-disabled announces that state.
      if(pending.has(n.id))move.setAttribute("aria-disabled","true");
      world.append(card);
      if(focused===n.id&&focusedMove)move.focus({preventScroll:true});
    }
  }
  async function persist(id,p){
    if(!owner||!loaded||pending.has(id))return;if(!canInteract()){render();return;}
    const token=revision,scope=owner;
    pending.set(id,p);render();say("Guardando posición…");
    try{
      await savePosition(scope.uid,scope.projectId,id,p);
      if(token!==revision)return;
      saved.set(id,p);pending.delete(id);render();if(active)say("Posición guardada.");onPositionSaved();
    }catch{
      if(token!==revision)return;
      pending.delete(id);render();if(active)say("No se pudo guardar la posición; se restauró la anterior.");
    }
  }
  panel.querySelector("[data-board-minus]").addEventListener("click",()=>setZoom(zoom/1.2));
  panel.querySelector("[data-board-plus]").addEventListener("click",()=>setZoom(zoom*1.2));
  panel.querySelector("[data-board-reset]").addEventListener("click",()=>{setZoom(1,0,0);viewport.scrollLeft=0;viewport.scrollTop=0;});
  panel.querySelector("[data-board-fit]").addEventListener("click",()=>{
    const extent=boardExtent(positions);setZoom(Math.min(viewport.clientWidth/extent.width,viewport.clientHeight/extent.height),0,0);viewport.scrollLeft=0;viewport.scrollTop=0;
  });
  viewport.addEventListener("wheel",e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();const r=viewport.getBoundingClientRect();setZoom(zoom*Math.exp(-e.deltaY*.004),e.clientX-r.left,e.clientY-r.top);},{passive:false});
  viewport.addEventListener("pointerdown",e=>{
    if(e.target.closest("[data-board-note]")||e.button!==0)return;
    viewport.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===1)pan={x:e.clientX,y:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
    if(pointers.size===2){const [a,b]=[...pointers.values()];pinch={distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),zoom};pan=null;}
  });
  viewport.addEventListener("pointermove",e=>{
    if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pinch&&pointers.size===2){const [a,b]=[...pointers.values()],r=viewport.getBoundingClientRect();setZoom(pinch.zoom*Math.hypot(a.x-b.x,a.y-b.y)/pinch.distance,(a.x+b.x)/2-r.left,(a.y+b.y)/2-r.top);}
    else if(pan&&pointers.size===1){viewport.scrollLeft=pan.left+pan.x-e.clientX;viewport.scrollTop=pan.top+pan.y-e.clientY;}
  });
  function end(e){if(!pointers.delete(e.pointerId))return;pinch=null;pan=null;if(pointers.size===1){const p=[...pointers.values()][0];pan={...p,left:viewport.scrollLeft,top:viewport.scrollTop};}}
  viewport.addEventListener("pointerup",end);viewport.addEventListener("pointercancel",end);viewport.addEventListener("lostpointercapture",end);
  function setSnapshot(items,edges,coordinates){all=items;visible=items;manualLinks=edges;saved=new Map(coordinates);loaded=true;failed=false;if(active)render();}
  return {setScope,clear,show,hide,setNotes,setLinks,setSnapshot};
}
