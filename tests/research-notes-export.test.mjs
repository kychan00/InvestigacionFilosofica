import test from "node:test";
import assert from "node:assert/strict";
import { notebookMarkdown,notebookApa,notebookXlsx,notebookFile,exportRows } from "../js/research-notes-export.js";
const source={workId:"w",title:"Arte y sociedad",authors:[{name:"Ana García"}],year:2026,type:"journal-article",journal:"Revista"};
const quote={id:"n",source,type:"quote",title:"Cita",body:"=SUM(1,2)\n<imagen> & ~~~",locator:{type:"page",value:"45"},bibliography:{authors:"García, A."}};
const thought={id:"p",source,type:"reflection",body:"Mi reflexión privada",bibliography:{authors:"García, A."}};
const detached={...quote,id:"d",source:{...source,workId:"removed"},body:"Otra edición"};
const context={projectTitle:"Teoría Crítica",scopeLabel:"Proyecto completo",notes:[quote,thought,detached],works:[{id:"w",subprojectId:"c"}],collections:[{id:"c",title:"Estética"}]};
test("scope, detached notes, exact bodies, and APA distinction",()=>{
 const rows=exportRows(context);assert.equal(rows.length,3);assert.equal(rows[0].body,quote.body);assert.equal(rows[2].collection,"Lectura retirada");assert.equal(rows[1].citation,"");
 const md=notebookMarkdown(context);assert.ok(md.includes("~~~~text\n"+quote.body+"\n~~~~"));assert.ok(md.includes("Mi reflexión privada"));
 const apa=notebookApa(context);assert.ok(apa.includes("García, 2026, p. 45"));assert.ok(!apa.includes(thought.body));assert.equal(apa.split(rows[0].reference).length,2);
 assert.equal(notebookFile(context,"xlsx").filename,"cuaderno-Teoria-Critica.xlsx");
 assert.equal(exportRows({...context,notes:[thought]}).length,1);
});
test("unknown APA metadata stays flagged, not fabricated",()=>{
 const n={...quote,bibliography:{},source:{...source,authors:[{name:"Ana García"}]}};
 const row=exportRows({...context,notes:[n]})[0];assert.equal(row.citation,"");assert.equal(row.reference,"");assert.match(row.warnings,/autoría/);
});
test("XLSX ZIP local records contain inline strings rather than formulas",async()=>{
 const bytes=new Uint8Array(await notebookXlsx(context).arrayBuffer()),v=new DataView(bytes.buffer),decoder=new TextDecoder();let pos=0;const files={};
 while(v.getUint32(pos,true)===0x04034b50){
   const size=v.getUint32(pos+18,true),length=v.getUint16(pos+26,true),extra=v.getUint16(pos+28,true),start=pos+30+length+extra;
   files[decoder.decode(bytes.slice(pos+30,pos+30+length))]=decoder.decode(bytes.slice(start,start+size));pos=start+size;
 }
 assert.equal(Object.keys(files).length,5);assert.equal(v.getUint32(pos,true),0x02014b50);
 assert.ok(files["[Content_Types].xml"].includes("spreadsheetml.sheet.main+xml"));
 const sheet=files["xl/worksheets/sheet1.xml"];assert.match(sheet,/<c r="H2" t="inlineStr"><is><t xml:space="preserve">=SUM/);
 assert.ok(sheet.includes("&lt;imagen&gt; &amp; ~~~"));assert.ok(!sheet.includes("<f>"));assert.ok(sheet.includes("Lectura retirada"));assert.match(sheet,/<autoFilter ref="A1:Z4"/);
});
