import {Editor,Node,Mark,Extension,getSchema} from "@tiptap/core";
import {Plugin,PluginKey,TextSelection,NodeSelection,Selection} from "@tiptap/pm/state";
import {rememberRichView,restoreRichView} from "../../../js/workspace/application/rich-view-memory.js";
import {createRichEditorController} from "../../../js/workspace/application/rich-editor-controller.js";
import {createRichReferenceNodeView} from "./reference-node-view.mjs";
import {createRichTodoNodeView} from "./todo-node-view.mjs";
import {readClipboard,clipboardReferenceText} from "../../../js/workspace/application/clipboard-policy.js";
import {Fragment,Slice} from "@tiptap/pm/model";
import {nodes,marks} from "./schema.mjs";
const attributes=spec=>Object.fromEntries(Object.entries(spec.attrs??{}).map(([k,v])=>[k,{default:v.default,rendered:false}]));
const extensions=[
 ...Object.entries(nodes).map(([name,spec])=>Node.create({name,topNode:name==="doc",group:spec.group,content:spec.content,atom:spec.atom,selectable:spec.selectable,whitespace:spec.whitespace,addAttributes(){return attributes(spec);},...(spec.toDOM?{renderHTML:({node})=>spec.toDOM(node)}:{})})),
 ...Object.entries(marks).map(([name,spec])=>Mark.create({name,excludes:spec.excludes,addAttributes(){return attributes(spec);},renderHTML:()=>spec.toDOM()}))
];
export const schema=getSchema(extensions);
export function roundTrip(json){const doc=schema.nodeFromJSON(json);doc.check();return doc.toJSON();}
export function mount(element,json){return new Editor({element,extensions,content:json,editable:false,injectCSS:false});}

// Experimental editable mount, not connected to workspace production or its existing lab.
// Canonical history owns all undo/redo; native structural mutations are rejected.
export function mountEditable(element,{model,allocateId,references,onOpenReference,onConsultBlock=null,unifiedCatalog=null,contentOnly=false,onStructure=null,onStatus=()=>{},onCandidate=null}){
  const controller=createRichEditorController({model,allocateId,references,unifiedCatalog});
  let syncing=false,destroyed=false,compositionTimer=null,compositionGeneration=0,compositionEnded=false,viewFailed=false,forcePlainPaste=false;
  let episode=0,candidateSource=null,compositionText=null;
  function evidence(source,json,text=null){
    if(destroyed||!onCandidate)return;
    if(candidateSource!==source){candidateSource=source;episode++;}
    try{onCandidate({key:episode,source,baseJson:controller.json(),candidateJson:json,compositionText:text});}catch{/* evidence cannot change editor transaction */}
  }
  function finishEvidence(){if(destroyed||!candidateSource)return;candidateSource=null;compositionText=null;try{onCandidate?.(null);}catch{}}
  const notify=(message)=>{
    if(destroyed)return;
    if(onCandidate){
      const rejected=controller.rejected;
      if(rejected)evidence("rejected",rejected.json);
      else if(!controller.composing)finishEvidence();
    }
    onStatus({message,pending:controller.pending,composing:controller.composing});
  };
  const guard=Extension.create({name:"ifCanonicalGuard",addProseMirrorPlugins(){
    return [new Plugin({key:new PluginKey("ifCanonicalGuard"),filterTransaction(tr){
      if(destroyed)return !tr.docChanged;
      if(syncing||!tr.docChanged)return true;
      if(viewFailed)return false;
      try{controller.prepare(tr.doc.toJSON());return true;}
      catch(error){if(!controller.pending)controller.reject(tr.doc.toJSON(),error);notify(error.message);return false;}
    }})];
  }});
  const referenceTypes=new Set(["pageRef","workRef","noteRef","citationRef"]);
  const localExtensions=extensions.map(ext=>ext.name==="todo"?ext.extend({addNodeView(){return ({node})=>createRichTodoNodeView({node,execute:()=>execute({kind:"toggleTodo",id:node.attrs.blockId}),canEdit:()=>!viewFailed&&!controller.pending&&!controller.composing},element.ownerDocument);}}):referenceTypes.has(ext.name)?ext.extend({addNodeView(){return ({node})=>createRichReferenceNodeView({node,model,references,onOpenReference,onConsultBlock,canOpen:()=>!viewFailed&&!controller.pending&&!controller.composing},element.ownerDocument);}}):ext);
  const editor=new Editor({element,extensions:[...localExtensions,guard],content:controller.json(),injectCSS:false,editable:true,
    editorProps:{
      attributes:{"aria-label":"Editor Tiptap experimental",role:"textbox","aria-multiline":"true"},
      // Intercept native paste before ProseMirror parses HTML. Never attach clipboard DOM.
      handlePaste(){return true;},
      handleDrop(){return true;},
      handleKeyDown(view,event){
        if(destroyed){event.preventDefault();return true;}
        if(event.isComposing||event.keyCode===229||controller.composing)return false;
        if((event.ctrlKey||event.metaKey)&&!event.altKey&&["z","y"].includes(event.key.toLowerCase())){
          event.preventDefault();execute({kind:event.key.toLowerCase()==="y"||event.shiftKey?"redo":"undo"});return true;
        }
        const sel=view.state.selection,point=listPoint(sel);
        if(point&&!event.ctrlKey&&!event.metaKey){
          const action=event.altKey&&!event.shiftKey&&event.key==="ArrowRight"?"indent":event.altKey&&!event.shiftKey&&event.key==="ArrowLeft"?"outdent":!event.altKey&&event.key==="Enter"&&!event.shiftKey?"split":!event.altKey&&event.key==="Backspace"&&!event.shiftKey&&point.offset===0&&point.path.at(-1)>0?"joinPrevious":null;
          if(action){event.preventDefault();execute({kind:"listEdit",id:point.id,path:point.path,offset:point.offset,action});return true;}
        }
        if(event.key==="Enter"&&event.shiftKey&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&sel.$from.sameParent(sel.$to)&&sel.$from.parent.isTextblock){
          event.preventDefault();view.dispatch(view.state.tr.insertText("\n"));return true;
        }
        if(event.key==="Backspace"&&!event.shiftKey&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&sel.empty&&sel.$from.depth===1&&sel.$from.parent.type.name==="paragraph"&&sel.$from.parentOffset===0){
          const id=sel.$from.parent.attrs.blockId,blocks=model.active(),i=blocks.findIndex(b=>b.id===id),previous=blocks[i-1],current=blocks[i];
          if(previous?.type==="paragraph"&&previous.payload.semanticRole===current.payload.semanticRole){
            event.preventDefault();execute({kind:"join",id:previous.id,followingId:id,offset:previous.payload.content.map(s=>s.text).join("").length});return true;
          }
        }
        if(event.key==="Enter"&&!event.shiftKey&&!event.ctrlKey&&!event.metaKey&&!event.altKey){
          const sel=view.state.selection;
          if(sel.empty&&sel.$from.depth===1&&sel.$from.parent.type.name==="paragraph"){
            event.preventDefault();execute({kind:"split",id:sel.$from.parent.attrs.blockId,offset:sel.$from.parentOffset});return true;
          }
        }
        return false;
      },
      handleDOMEvents:{
        copy(view,event){return writeClipboard(view,event,false);},
        cut(view,event){return writeClipboard(view,event,true);},
        paste(view,event){
          event.preventDefault();
          if(destroyed)return true;
          if(controller.pending||viewFailed||controller.composing){notify("Resuelva la edición pendiente antes de pegar.");return true;}
          const sel=view.state.selection;
          if(!(sel instanceof TextSelection)||!sel.$from.sameParent(sel.$to)||!sel.$from.parent.isTextblock){
            notify("Pegue dentro de un párrafo o elemento de lista. La selección entre bloques no se sustituye automáticamente.");return true;
          }
          try{
            const data=event.clipboardData;
            const imported=readClipboard({plain:data?.getData("text/plain")??"",html:data?.getData("text/html")??"",forcePlain:forcePlainPaste},element.ownerDocument);
            if(!imported.segments.length){notify(imported.reason);return true;}
            const {schema}=view.state;
            const fragment=Fragment.fromArray(imported.segments.map(s=>schema.text(s.text,(s.marks??[]).map(m=>schema.mark(m.type,m.type==="link"?{href:m.href}:undefined)))));
            const tr=view.state.tr.replaceSelection(new Slice(fragment,0,0));
            const candidate=tr.doc.toJSON();
            controller.prepare(candidate);
            view.dispatch(tr);
            notify(controller.pending?"Edición rechazada; recupere el borrador.":imported.reason);
          }catch(error){notify(error.message+" El documento no se modificó; el portapapeles permanece disponible.");}
          return true;
        },
        compositionstart(){
          if(destroyed)return true;
          clearTimeout(compositionTimer);compositionGeneration++;compositionEnded=false;compositionText=null;
          try{controller.startComposition();notify("Componiendo texto…");}catch(error){notify(error.message);}
          return false;
        },
        compositionupdate(view,event){
          if(destroyed)return true;
          if(onCandidate&&controller.composing&&!controller.rejected){compositionText=typeof event.data==="string"?event.data:null;evidence("composition",view.state.doc.toJSON(),compositionText);}
          return false;
        },
        compositionend(view,event){
          if(destroyed)return true;
          if(onCandidate&&controller.composing&&!controller.rejected){compositionText=typeof event.data==="string"?event.data:compositionText;evidence("composition",view.state.doc.toJSON(),compositionText);}
          compositionEnded=true;const generation=++compositionGeneration;
          clearTimeout(compositionTimer);scheduleCompositionFinish(generation);return false;
        }
      }
    },
    onTransaction({editor,transaction}){
      if(destroyed||syncing||!transaction.docChanged)return;
      try{controller.accept(editor.getJSON());if(onCandidate&&controller.composing&&!controller.rejected)evidence("composition",editor.getJSON(),compositionText);notify("Contenido local actualizado.");}
      catch(error){viewFailed=true;notify(error.message);}
    }
  });
  function scheduleCompositionFinish(generation,attempt=0){
    compositionTimer=setTimeout(()=>{
      if(destroyed||generation!==compositionGeneration||!compositionEnded||!controller.composing)return;
      if(editor.view.composing){
        if(attempt<40)scheduleCompositionFinish(generation,attempt+1);
        else notify("El navegador todavía está componiendo. Termine la escritura y pulse Finalizar composición.");
        return;
      }
      try{controller.finishComposition(editor.getJSON());compositionEnded=false;notify("Composición aplicada.");}
      catch(error){viewFailed=true;notify(error.message);}
    },attempt?25:0);
  }
  function writeClipboard(view,event,cut){
    if(destroyed){event.preventDefault();return true;}
    const sel=view.state.selection;
    if(sel.empty)return false;
    event.preventDefault();
    if(cut&&(controller.pending||controller.composing||viewFailed||!(sel instanceof TextSelection)||!sel.$from.sameParent(sel.$to)||!sel.$from.parent.isTextblock)){
      notify("Cortar solo está disponible dentro de un bloque editable. Use copiar y archive referencias explícitamente.");return true;
    }
    try{
      const fragment=sel.content().content;
      const text=fragment.textBetween(0,fragment.size,"\n",node=>{
        const b=model.get(node.attrs.blockId);
        return clipboardReferenceText(b,b&&references?.describe(b));
      });
      if(!event.clipboardData)throw new Error("El navegador no permite escribir al portapapeles.");
      event.clipboardData.clearData();
      event.clipboardData.setData("text/plain",text);
      if(cut){
        const tr=view.state.tr.deleteSelection();
        controller.prepare(tr.doc.toJSON());view.dispatch(tr);
        notify(controller.pending||viewFailed?"Texto copiado; eliminación rechazada.":"Texto copiado y eliminado.");
      }else notify("Selección copiada como texto plano.");
    }catch(error){notify(error.message);}
    return true;
  }
  const savedView=restoreRichView(model);
  if(savedView){
    try{editor.view.dispatch(editor.state.tr.setSelection(Selection.fromJSON(editor.state.doc,savedView)));}
    catch{/* Invalid engine position: retain default selection without altering content. */}
  }
  function listPoint(s=editor.state.selection){
    if(!s.empty||s.$from.depth<3||s.$from.parent.type.name!=="itemText"||s.$from.node(1).type.name!=="list")return null;
    const p=s.$from,path=[];
    for(let depth=1;depth<p.depth;depth+=2)path.push(p.index(depth));
    return {id:p.node(1).attrs.blockId,path,offset:p.parentOffset};
  }
  function selection(){
    const s=editor.state.selection;
    if(s instanceof NodeSelection&&s.node.attrs.blockId){const point={id:s.node.attrs.blockId,offset:0};return {anchor:point,head:point};}
    const point=$p=>$p.depth>0?{id:$p.node(1).attrs.blockId,offset:$p.pos-$p.start(1)}:null;
    return {anchor:point(s.$anchor),head:point(s.$head)};
  }
  function sync(json,saved){
    syncing=true;
    try{
      const {state,view}=editor,doc=state.schema.nodeFromJSON(json);doc.check();
      let tr=state.tr.replaceWith(0,state.doc.content.size,doc.content);
      function find(point){
        if(!point)return null;
        let result=null;
        tr.doc.forEach((n,pos)=>{
          if(n.attrs.blockId!==point.id)return;
          if(n.isTextblock)result=pos+1+Math.max(0,Math.min(point.offset,n.content.size));
          if(n.type.name==="list"){
            let container=n,start=pos+1;const path=point.path??[0];
            for(let i=0;i<path.length;i++){
              const index=path[i];if(index<0||index>=container.childCount)return;
              let itemPos=start;for(let j=0;j<index;j++)itemPos+=container.child(j).nodeSize;
              const item=container.child(index),text=item.firstChild;
              if(i===path.length-1){result=itemPos+2+Math.max(0,Math.min(point.offset,text.content.size));return;}
              if(item.childCount<2)return;
              container=item.child(1);start=itemPos+2+text.nodeSize;
            }
          }
        });
        return result;
      }
      const a=find(saved?.anchor),h=find(saved?.head);
      if(a!==null&&h!==null)tr=tr.setSelection(TextSelection.create(tr.doc,a,h));
      view.dispatch(tr);
      if(!editor.state.doc.eq(doc))throw new Error("No se pudo sincronizar la vista experimental.");
    }finally{syncing=false;}
  }
  function execute(intent,preservedSelection=null){
    if(destroyed)return false;
    if(contentOnly&&!["listEdit","listKind","headingLevel","toggleTodo","undo","redo"].includes(intent.kind)){
      if(onStructure&&!viewFailed&&!controller.pending&&!controller.composing&&["insert","move","duplicate","split","join","archive","restore","convertSlash"].includes(intent.kind)){
        onStructure(intent);return false; // No speculative local structure.
      }
      notify("Operación estructural no disponible.");return false;
    }
    if(viewFailed){notify("Vista desincronizada; vuelva a sincronizar antes de continuar.");return false;}
    let applied=false;
    try{const point=listPoint(),saved=preservedSelection&&["notebookCitation","unifiedReference"].includes(intent.kind)?preservedSelection:point?{anchor:point,head:point}:selection(),result=controller.command(intent);applied=true;
      if(intent.kind==="listEdit"){const point={id:intent.id,...result.result.selection};sync(result.json,{anchor:point,head:point});}
      else if(intent.kind==="join"&&Number.isSafeInteger(intent.offset)){const point={id:intent.id,offset:intent.offset};sync(result.json,{anchor:point,head:point});}
      else if(intent.kind==="split"&&Array.isArray(result.result)){const point={id:result.result[1].id,offset:0};sync(result.json,{anchor:point,head:point});}
      else if(["insert","duplicate","restore","convertSlash","reference"].includes(intent.kind)&&result.result?.id){
        const point={id:result.result.id,offset:0};sync(result.json,{anchor:point,head:point});
        // Non-text blocks receive a node selection when possible; no second editor.
        const {state,view}=editor;
        state.doc.forEach((node,pos)=>{
          if(node.attrs.blockId===point.id&&node.isAtom&&NodeSelection.isSelectable(node))view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc,pos)));
        });
      }else sync(result.json,saved);
      notify("Operación local aplicada.");return true;
    }catch(error){if(applied)viewFailed=true;notify(applied?"Cambio canónico aplicado; vista desincronizada. "+error.message:error.message);return false;}
  }
  return {editor,controller,execute,selection,listPoint,
    captureSelection(){
      if(destroyed)return null;
      const s=editor.state.selection,points=selection();
      if(!(s instanceof TextSelection)||!points.anchor||!points.head||points.anchor.id!==points.head.id)return null;
      return {points,json:s.toJSON(),doc:editor.state.doc};
    },
    restoreCapturedSelection(saved){
      if(destroyed||!saved||!editor.state.doc.eq(saved.doc)||viewFailed||controller.pending||controller.composing)return false;
      editor.view.focus();
      editor.view.dispatch(editor.state.tr.setSelection(Selection.fromJSON(editor.state.doc,saved.json)));
      return true;
    },focusBlock(id,offset=0){
    if(destroyed)return false;
    let point=null;
    editor.state.doc.forEach((n,pos)=>{if(n.attrs.blockId===id)point={n,pos};});
    if(!point)return false;
    const {n,pos}=point,state=editor.state;
    // Selection.near may leave an empty list and enter its neighbour.
    // Select the first item text explicitly or the empty list as a node.
    let sel;
    if(n.isTextblock)sel=TextSelection.create(state.doc,pos+1+Math.max(0,Math.min(offset,n.content.size)));
    else if(n.type.name==="list"&&n.childCount&&n.firstChild.firstChild?.isTextblock)
      sel=TextSelection.create(state.doc,pos+3+Math.max(0,Math.min(offset,n.firstChild.firstChild.content.size)));
    else if(NodeSelection.isSelectable(n))sel=NodeSelection.create(state.doc,pos);
    else return false;
    // Focus before installing the selection; no second focus call that
    // could restore a stale selection. Confirm the actual canonical identity.
    editor.view.focus();
    if(editor.view.state.doc!==state.doc)return false;
    editor.view.dispatch(editor.view.state.tr.setSelection(sel));
    const actual=selection();
    return actual.anchor?.id===id&&actual.head?.id===id&&editor.view.hasFocus();
  },setPlainPaste(value){forcePlainPaste=value===true;},get blocked(){return destroyed||viewFailed||controller.pending||controller.composing;},canSuspend:()=>!destroyed&&!viewFailed&&!controller.composing&&!controller.pending,
    get compositionCanFinish(){return !destroyed&&compositionEnded&&controller.composing;},
    finishComposition(){if(destroyed||!compositionEnded||!controller.composing)return false;clearTimeout(compositionTimer);scheduleCompositionFinish(++compositionGeneration);return true;},
    resync(){if(destroyed||controller.pending||controller.composing)return false;try{sync(controller.resyncCanonical(),selection());viewFailed=false;notify("Vista sincronizada.");return true;}catch(error){viewFailed=true;notify(error.message);return false;}},
    discardRejected(){if(destroyed)return false;try{sync(controller.discardRejected(),selection());viewFailed=false;notify("Borrador rechazado descartado.");return true;}catch(error){viewFailed=true;notify(error.message);return false;}},
    destroy(){
      if(destroyed)return;
      destroyed=true;compositionGeneration++;clearTimeout(compositionTimer);compositionTimer=null;
      // Selection memory is best effort; never let it prevent engine teardown.
      try{if(!viewFailed&&!controller.pending&&!controller.composing)rememberRichView(model,editor.state.selection.toJSON());}
      catch{/* keep canonical content, without restoring an uncertain selection */}
      finally{candidateSource=null;compositionText=null;editor.destroy();}
    }
  };
}
