// Only owned, retired reading nodes. Clear descendants even when a consumer
// retained an individual heading or definition cell before detachment.
export function clearRetiredReadingContent(node){
 if(!node)return;
 for(const child of Array.from(node.children??[]))clearRetiredReadingContent(child);
 if(["INPUT","TEXTAREA","SELECT"].includes(node.tagName))node.value="";
 node.removeAttribute?.("aria-label");
 node.removeAttribute?.("data-reading-id");
 node.textContent="";
}
