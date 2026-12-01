import {validateTriagePacket,validateTriageResult,makeTriageReport,runAuthorityTriage,summarizeAuthorityTriage} from "../../src/core/author-authority-qwen-triage-v2.js";
const $=id=>document.getElementById(id);
let packet=null,results=[],busy=false,controller=null;
const status=s=>$("status").textContent=s;
async function jsonFile(f){if(!f||f.size>32*1024*1024)throw Error("Archivo ausente o demasiado grande.");return JSON.parse(await f.text());}
async function verifyPacket(value){
 validateTriagePacket(value);
 const {packetSha256,...body}=value;
 const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(body)));
 const hash=[...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,"0")).join("");
 if(hash!==packetSha256)throw Error("El checksum del paquete no coincide.");
 return value;
}
function paint(){
 $("packet").disabled=busy;
 $("resume").disabled=busy||!packet;
 $("start").disabled=busy||!packet||results.length===packet.cases.length;
 $("stop").disabled=!busy||Boolean(controller?.signal.aborted);
 $("export").disabled=!packet||!results.length;
 if(packet){$("progress").max=packet.cases.length;$("progress").value=results.length;const s=summarizeAuthorityTriage(packet,results);$("summary").textContent=JSON.stringify(s,null,2);}
 else{$("progress").max=1;$("progress").value=0;$("summary").textContent="";}
}
$("packet").onchange=async e=>{
 if(busy)return;
 try{
  if(results.length&&!confirm("Cambiar de muestra reemplaza los resultados de esta sesión. ¿Continuar?"))return;
  packet=await verifyPacket(await jsonFile(e.target.files[0]));results=[];status("Paquete verificado. Pulse Procesar todos los casos.");
 }catch(error){status(error.message);}finally{e.target.value="";paint();}
};
$("resume").onchange=async e=>{
 if(busy||!packet)return;
 try{
  const incoming=validateTriageResult(packet,await jsonFile(e.target.files[0]));
  const merged=new Map(results.map(r=>[r.audit_id,r]));
  for(const r of incoming){if(merged.has(r.audit_id)&&JSON.stringify(merged.get(r.audit_id))!==JSON.stringify(r))throw Error("Resultados incompatibles: "+r.audit_id);merged.set(r.audit_id,r);}
  results=[...merged.values()];status("Informe importado. Se procesarán solo los casos pendientes.");
 }catch(error){status(error.message);}finally{e.target.value="";paint();}
};
$("start").onclick=async()=>{
 if(busy||!packet)return;
 busy=true;controller=new AbortController();paint();let scorer=null;
 try{
  if(!navigator.gpu)throw Error("WebGPU no está disponible. No se sustituirá el modelo por resultados inventados.");
  status("Cargando Qwen3 Q8…");
  const {createQwen3BrowserQ8Scorer}=await import("../../vendor/qwen3/qwen3-browser-q8.bundle.mjs");
  scorer=await createQwen3BrowserQ8Scorer({onProgress:e=>status("Modelo: "+e.file+" · "+Math.round(e.percent)+" %")});
  if(typeof scorer.scoreAuthorityEvidence!=="function")throw Error("El bundle no contiene el contrato de auditoría actualizado.");
  const report=await runAuthorityTriage(packet,{score:scorer.scoreAuthorityEvidence,existing:results,signal:controller.signal,onResult:r=>{results.push(r);paint();status("Procesados "+results.length+" de "+packet.cases.length+" · "+r.audit_id);}});
  results=report.results;status(controller.signal.aborted?"Ejecución detenida. Exporte el progreso.":"Lote terminado. Exporte las puntuaciones provisionales.");
 }catch(error){status("Ejecución incompleta: "+error.message+" · Puede exportar el progreso y reanudar.");}
 finally{try{await scorer?.dispose();}catch{}busy=false;controller=null;paint();}
};
$("stop").onclick=()=>{controller?.abort();paint();status("Deteniendo después de la operación en curso…");};
$("export").onclick=()=>{
 try{const report=makeTriageReport(packet,results);const u=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)+"\n"],{type:"application/json"}));const a=document.createElement("a");a.href=u;a.download="authority-v2-qwen-triage.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);}
 catch(e){status(e.message);}
};
window.addEventListener("beforeunload",e=>{if(busy||results.length){e.preventDefault();e.returnValue="";}});
paint();
