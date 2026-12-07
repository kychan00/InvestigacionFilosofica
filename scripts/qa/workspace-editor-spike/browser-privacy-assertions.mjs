import assert from "node:assert/strict";
// Fixture-only assertions: inspect text and form values regardless of visibility.
export async function assertFixtureAbsent(page,markers){
 const found=await page.evaluate(markers=>{
  const root=document.getElementById("spike")??document.body;
  const text=root.textContent??"";
  const controls=[...root.querySelectorAll("input,textarea,select")].map(node=>node.value);
  return markers.map(marker=>text.includes(marker)||controls.some(value=>value.includes(marker)));
 },markers);
 assert.ok(found.every(value=>!value),"Retired fixture content remains in DOM or a form value");
}
export async function assertRetiredNode(handle,{detached=false}={}){
 assert.ok(handle,"Expected a live node before retirement");
 const state=await handle.evaluate(node=>({empty:node.textContent==="",connected:node.isConnected,fields:[...node.querySelectorAll("input,textarea,select")].every(field=>!field.value)}));
 assert.equal(state.empty,true,"Retired node retains text");
 assert.equal(state.fields,true,"Retired node retains form values");
 if(detached)assert.equal(state.connected,false,"Retired node is still connected");
}
