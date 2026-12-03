import {Editor,Node,Mark,getSchema} from "@tiptap/core";
import {nodes,marks} from "./schema.mjs";
const attributes=spec=>Object.fromEntries(Object.entries(spec.attrs??{}).map(([k,v])=>[k,{default:v.default,rendered:false}]));
const extensions=[
 ...Object.entries(nodes).map(([name,spec])=>Node.create({name,topNode:name==="doc",group:spec.group,content:spec.content,atom:spec.atom,selectable:spec.selectable,whitespace:spec.whitespace,addAttributes(){return attributes(spec);},...(spec.toDOM?{renderHTML:({node})=>spec.toDOM(node)}:{})})),
 ...Object.entries(marks).map(([name,spec])=>Mark.create({name,excludes:spec.excludes,addAttributes(){return attributes(spec);},renderHTML:()=>spec.toDOM()}))
];
export const schema=getSchema(extensions);
export function roundTrip(json){const doc=schema.nodeFromJSON(json);doc.check();return doc.toJSON();}
export function mount(element,json){return new Editor({element,extensions,content:json,editable:false,injectCSS:false});}
