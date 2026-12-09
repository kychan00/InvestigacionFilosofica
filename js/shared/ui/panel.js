import { createElement } from "../dom/elements.js";
import { createScopeLifecycle } from "../lifecycle/scope.js";

// Slots accept trusted Nodes from the same document, owned by the caller.
// Replacing a slot does not destroy caller-owned component instances.
export function createSectionHeader(initial = {}, doc = globalThis.document) {
  const scope = createScopeLifecycle();
  const title = createElement("h2", { className: "if-ui-heading" }, doc);
  const subtitle = createElement("p", { className: "if-ui-subtitle" }, doc);
  const copy = createElement("div", { className: "if-ui-header-copy", children: [title, subtitle] }, doc);
  const actions = createElement("div", { className: "if-ui-actions" }, doc);
  const element = createElement("header", { className: "if-ui-section-header", children: [copy, actions] }, doc);
  let props = {};
  function update(next = {}) {
    if (scope.disposed) return;
    const p = { title: "", subtitle: "", actions: null, ...props, ...next };
    if (typeof p.title !== "string" || typeof p.subtitle !== "string") throw new TypeError("Expected header text");
    if (p.actions && p.actions.ownerDocument !== doc) throw new TypeError("Invalid actions slot");
    title.textContent = p.title;
    subtitle.textContent = p.subtitle;
    subtitle.hidden = !p.subtitle;
    if (p.actions !== props.actions) actions.replaceChildren(...(p.actions ? [p.actions] : []));
    actions.hidden = !p.actions;
    props = p;
  }
  update(initial);
  return { element, update, destroy() { if (scope.disposed) return; scope.dispose(); actions.replaceChildren(); element.remove(); props = {}; } };
}

export function createPanel(initial = {}, doc = globalThis.document) {
  const scope = createScopeLifecycle();
  const header = createSectionHeader(initial, doc);
  const body = createElement("div", { className: "if-ui-panel-body" }, doc);
  const element = createElement("section", { className: "if-ui-panel", children: [header.element, body] }, doc);
  let content;
  function update(next = {}) {
    if (scope.disposed) return;
    if ("content" in next && next.content && next.content.ownerDocument !== doc) throw new TypeError("Invalid content slot");
    header.update(next);
    if ("content" in next && next.content !== content) {
      content = next.content;
      body.replaceChildren(...(content ? [content] : []));
    }
    element.className = "if-ui-panel" + (next.card === undefined ? (element.className.includes("--card") ? " if-ui-panel--card" : "") : next.card ? " if-ui-panel--card" : "");
  }
  update(initial);
  return { element, body, update, destroy() { if (scope.disposed) return; try { scope.dispose(); } finally { header.destroy(); body.replaceChildren(); content = null; element.remove(); } } };
}

export function createCard(props, doc) {
  const panel = createPanel({ ...props, card: true }, doc);
  return { ...panel, update(next) { panel.update({ ...next, card: true }); } };
}
