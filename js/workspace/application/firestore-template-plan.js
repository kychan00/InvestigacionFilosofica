import {pageTemplate} from "../domain/page-templates.js";
import {createPageTree} from "../domain/page-tree.js";
import {validatePageTreeOperation,planPageTreeOperation} from "./page-tree-operation.js";
import {workspaceDocumentPath,decodeWorkspaceRoot,decodePageRecord,encodePageRecord,encodeBlockRecord} from "./firestore-record-codec.js";
import {repositoryFail as fail} from "./workspace-repository-contract.js";
import {assessFirestoreRuleBudget} from "./firestore-operation-budget.js";
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const exact=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const placeholderTime=Object.freeze({seconds:0,nanoseconds:0});
function withoutTimes({createdAt,updatedAt,...record}){return record;}
// Illustrative direct-client rules profile: root checks new page, page
// checks root before/after and all headings, each heading checks page
// before/after. No assumed cache. This is NOT an implemented rules profile.
export function estimateTemplateRuleBudget(templateId){
  const n=pageTemplate(templateId).sections.length;
  if(!n)fail("INVALID","Seleccione una plantilla académica.");
  return assessFirestoreRuleBudget({operations:[
    {kind:"root",get:0,exists:1,getAfter:1},
    {kind:"page",get:1,exists:0,getAfter:1+n},
    ...Array.from({length:n},()=>({kind:"heading",get:0,exists:1,getAfter:1}))
  ]});
}
// Pure transaction compiler for a future trusted executor. The caller must
// obtain actor and EVERY observation inside the same authorized transaction,
// not from a browser request or import. No SDK, I/O, credentials or writes.
// No token returned by this function authorizes execution.
function planPageCreation({actor,scope,operation,observation},free){
  if(!actor||actor.emailVerified!==true)fail("UNAUTHENTICATED","Identidad verificada requerida.");
  validatePageTreeOperation(operation);
  const i=operation.intent;
  if(i.kind!=="create"||(i.templateId==="free")!==free)fail("INVALID","Clase de creación incompatible.");
  const template=pageTemplate(i.templateId);
  const pagePath=workspaceDocumentPath(actor.uid,scope,"wsPages",i.id),rootPath=pagePath.slice(0,-2);
  if(i.blockIds.length!==template.sections.length)fail("INVALID","Identidades de plantilla incompletas.");
  const blockPaths=i.blockIds.map(id=>workspaceDocumentPath(actor.uid,scope,"wsBlocks",id));
  workspaceDocumentPath(actor.uid,scope,"wsPages",operation.operationId);
  if(!exact(observation,["root","pages","blockExistence","complete"])||observation.complete!==true||
    !Array.isArray(observation.pages)||observation.pages.length>500||!Array.isArray(observation.blockExistence))fail("INVALID","Se requiere inventario completo y lecturas de existencia.");
  const root=decodeWorkspaceRoot(scope,observation.root);
  if(!root.writable)fail("READ_ONLY","Ámbito no editable.");
  if(root.treeRevision!==operation.expectedTreeRevision)fail("CONFLICT","El árbol de páginas cambió.");
  if(root.lastTreeOperationId===operation.operationId)fail("CONFLICT","Operación ya utilizada; requiere reconciliación.");
  if(observation.pages.length>=500)fail("LIMIT","Límite de páginas del ámbito.");
  const decoded=observation.pages.map(p=>{
    if(!exact(p,["id","data"]))fail("INVALID","Registro observado inválido.");
    return decodePageRecord(p.id,p.data);
  });
  const pages=createPageTree(decoded.map(d=>d.record));
  const exists=new Map();
  for(const x of observation.blockExistence){
    if(!exact(x,["id","exists"])||typeof x.exists!=="boolean"||!i.blockIds.includes(x.id)||exists.has(x.id))fail("INVALID","Lectura de existencia incompleta o duplicada.");
    exists.set(x.id,x.exists);
  }
  if(exists.size!==i.blockIds.length)fail("INVALID","Faltan lecturas de existencia de bloques.");
  if([...exists.values()].some(Boolean))fail("CONFLICT","Identidad de bloque ya utilizada.");
  const plan=planPageTreeOperation({op:operation,scope,pages,treeRevision:root.treeRevision,hasBlockId:id=>exists.get(id)!==false});
  // First trusted protocol does not rewrite neighbouring ranks. A dense
  // insertion must fail intact, not silently reorder or partially create.
  if(plan.changed.length!==1||plan.changed[0].id!==i.id)fail("LIMIT","La posición requiere reordenar otras páginas.");
  const p=plan.changed[0];
  const physicalPage=withoutTimes(encodePageRecord(p,{schemaVersion:1,structureRevision:1,createdAt:placeholderTime,updatedAt:placeholderTime}));
  const writes=[
    {method:"update",path:rootPath,fields:{treeRevision:root.treeRevision+1,lastTreeOperationId:operation.operationId,lastTreePageId:i.id},serverTimestampFields:["updatedAt"]},
    {method:"create",path:pagePath,fields:physicalPage,serverTimestampFields:["createdAt","updatedAt"]},
    ...plan.blocks.map((b,index)=>({method:"create",path:blockPaths[index],fields:withoutTimes(encodeBlockRecord(b,{lastOperationId:operation.operationId,lastOperationKind:"template",createdAt:placeholderTime,updatedAt:placeholderTime},scope)),serverTimestampFields:["createdAt","updatedAt"]}))
  ];
  return freeze({protocol:"trusted-template-v1",authorized:false,clientRulesSupported:false,requiresSingleTransaction:true,
    scope:{...scope},operationId:operation.operationId,expectedTreeRevision:root.treeRevision,treeRevision:root.treeRevision+1,
    pageId:i.id,blockIds:[...i.blockIds],writes,clientBudgetEstimate:free?null:estimateTemplateRuleBudget(i.templateId)});
}

export const planFirestoreTemplateCreation=args=>planPageCreation(args,false);
export const planFirestoreFreePageCreation=args=>planPageCreation(args,true);
