// Reuse only unique bibliographic cards with identical source markup.
// Live save indicators, focus and open details remain untouched on those cards.
const rendered = new WeakMap();
function uniqueCards(nodes) {
  const map = new Map(), duplicates = new Set();
  for (const node of nodes) {
    const key = node.classList.contains("result-card") && node.dataset.resultCardKey;
    if (!key) continue;
    if (map.has(key)) duplicates.add(key);
    else map.set(key, node);
  }
  for (const key of duplicates) map.delete(key);
  return map;
}
export function reconcileResultMarkup(container, markup) {
  const template = container.ownerDocument.createElement("template");
  template.innerHTML = markup;
  const old = [...container.children], incoming = [...template.content.children];
  const existing = uniqueCards(old), next = uniqueCards(incoming);
  const skeleton = old.find(n => n.classList.contains("search-loading-grid"));
  const progress = old.find(n => n.classList.contains("search-live-progress"));
  const desired = incoming.map(node => {
    const key = node.dataset.resultCardKey;
    const previous = key && next.get(key) === node && existing.get(key);
    const signature = node.outerHTML;
    if (previous && rendered.get(previous) === signature) return previous;
    if (previous) {
      // Preserve expanded explanations on metadata/rank updates.
      const priorDetails = [...previous.querySelectorAll("details")];
      [...node.querySelectorAll("details")].forEach((detail, i) => {
        if (priorDetails[i]?.open) detail.open = true;
      });
    }
    if (node.classList.contains("search-loading-grid") && skeleton &&
        skeleton.outerHTML === signature) return skeleton;
    if (node.classList.contains("search-live-progress") && progress) {
      // Spinner remains mounted while only status copy changes.
      const oldText = progress.querySelector("div"), newText = node.querySelector("div");
      if (oldText && newText) {
        progress.className = node.className;
        if (oldText.innerHTML !== newText.innerHTML) oldText.innerHTML = newText.innerHTML;
        return progress;
      }
    }
    if (key) rendered.set(node, signature);
    return node;
  });
  const keep = new Set(desired);
  for (const node of old) if (!keep.has(node)) node.remove();
  let cursor = container.firstElementChild;
  for (const node of desired) {
    if (node === cursor) cursor = cursor.nextElementSibling;
    else container.insertBefore(node, cursor);
  }
}
