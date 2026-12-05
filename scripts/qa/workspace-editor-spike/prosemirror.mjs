import {Schema} from "prosemirror-model";
import {EditorState} from "prosemirror-state";
import {EditorView} from "prosemirror-view";
import {nodes,marks} from "./schema.mjs";
export const schema=new Schema({nodes,marks});
export function roundTrip(json){const doc=schema.nodeFromJSON(json);doc.check();return doc.toJSON();}
export function mount(element,json){return new EditorView(element,{state:EditorState.create({schema,doc:schema.nodeFromJSON(json)}),editable:()=>false});}
