const NS="http://www.w3.org/2000/svg";
const svgEl=(tag,attrs,text)=>{const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text!=null)n.textContent=text;return n;};
const brief=(v,max=32)=>{const s=String(v||"");return s.length>max?s.slice(0,max-1)+"…":s;};
const noteLabel=n=>n.title||brief(n.body,52)||"Anotación";
const author=n=>(n.source?.authors||[]).map(a=>a.name).join("; ");

let renderSequence=0;
// Shared renderer; no repository or Firebase dependency.
export function renderNoteAtlasGraph(graph,data){
  const svg=svgEl("svg",{viewBox:"0 0 940 100",role:"img","aria-label":data.graphLabel??"Constelación de notas y fuentes; utilice el listado para abrir anotaciones."});
  const edgeLayer=svgEl("g",{}),nodeLayer=svgEl("g",{});svg.append(edgeLayer,nodeLayer);
  const positions=new Map();
  let y=30;
  const markerId="note-atlas-arrow-"+(++renderSequence);
  const marker=svgEl("marker",{id:markerId,markerWidth:8,markerHeight:8,refX:7,refY:4,orient:"auto",markerUnits:"userSpaceOnUse"});
  if(data.manual.some(l=>l.direction==="directed")){marker.append(svgEl("path",{d:"M0 0 L8 4 L0 8 Z",fill:"currentColor"}));const defs=svgEl("defs",{});defs.append(marker);svg.prepend(defs);}
  function line(a,b,kind,type="",directed=false){
    if(!a||!b)return;
    if(directed){const dx=a.x-b.x,dy=a.y-b.y,scale=1/Math.max(Math.abs(dx)/80,Math.abs(dy)/32,1);b={x:b.x+dx*scale,y:b.y+dy*scale};}
    const path=svgEl("path",{d:"M"+a.x+" "+a.y+" C"+((a.x+b.x)/2)+" "+a.y+" "+((a.x+b.x)/2)+" "+b.y+" "+b.x+" "+b.y,class:"note-atlas-edge "+kind+(type==="contradiction"?" is-contradiction":"")});
    if(directed)path.setAttribute("marker-end","url(#"+markerId+")");edgeLayer.append(path);
  }
  for(const group of data.groups){
    const rows=Math.ceil(group.notes.length/4),h=Math.max(86,rows*94);
    const root={x:175,y:y+h/2};
    const label=svgEl("g",{class:"note-atlas-source"});
    label.append(svgEl("rect",{x:15,y:root.y-30,width:160,height:60,rx:7}),svgEl("text",{x:25,y:root.y-8},brief(group.label??group.source?.title,24)),svgEl("text",{x:25,y:root.y+12,class:"note-atlas-small"},brief((group.source?.authors||[]).map(a=>a.name).join("; "),24)));
    nodeLayer.append(label);
    group.notes.forEach((n,i)=>{
      const x=215+(i%4)*180,ny=y+Math.floor(i/4)*94+10,p={x:x+80,y:ny+32};
      positions.set(n.id,p);if(group.provenance!==false)line(root,{x,y:p.y},"provenance");
      const node=svgEl("g",{class:"note-atlas-node","data-note-type":n.type});
      node.append(svgEl("rect",{x,y:ny,width:160,height:64,rx:7}),svgEl("text",{x:x+10,y:ny+23},brief(noteLabel(n),24)),svgEl("text",{x:x+10,y:ny+43,class:"note-atlas-small"},brief((n.locator?.value?"p./loc. "+n.locator.value+" · ":"")+author(n),25)));
      node.append(svgEl("title",{},noteLabel(n)+" · "+(n.source?.title||"")+" · "+author(n)));
      nodeLayer.append(node);
    });
    y+=h+18;
  }
  for(const l of data.suggested)line(positions.get(l.fromId),positions.get(l.toId),"suggested");
  for(const l of data.manual)line(positions.get(l.fromId),positions.get(l.toId),"manual",l.type,l.direction==="directed");
  svg.setAttribute("viewBox","0 0 940 "+(y+10));svg.style.minWidth="760px";graph.append(svg);

}
