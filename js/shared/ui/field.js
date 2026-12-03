import { createElement } from "../dom/elements.js";
import { createScopeLifecycle } from "../lifecycle/scope.js";

// IDs are supplied by the consumer; never derive them from a private title.
export function createField(initial = {}, doc = globalThis.document) {
  const { id, type = "text" } = initial;
  if (typeof id !== "string" || !/^[A-Za-z][A-Za-z0-9_-]{0,127}$/.test(id)) throw new TypeError("Stable field id required");
  if (!["text", "search"].includes(type)) throw new TypeError("Unsupported field type");
  const scope = createScopeLifecycle();
  const label = createElement("label", { className: "if-ui-field-label", attrs: { for: id } }, doc);
  const input = createElement("input", { className: "if-ui-input", attrs: { id, type } }, doc);
  const help = createElement("p", { className: "if-ui-field-help", attrs: { id: id + "-help" } }, doc);
  const element = createElement("div", { className: "if-ui-field", children: [label, input, help] }, doc);
  let props = {}, composing = false;
  function update(next = {}) {
    if (scope.disposed) return;
    if (("id" in next && next.id !== id) || ("type" in next && next.type !== type)) throw new TypeError("Field identity is immutable");
    const p = { label: "", value: "", help: "", error: "", placeholder: "", disabled: false, ...props, ...next };
    if (typeof p.label !== "string" || !p.label.trim() || ["value", "help", "error", "placeholder"].some(k => typeof p[k] !== "string")) throw new TypeError("Invalid field text");
    if (p.onChange != null && typeof p.onChange !== "function") throw new TypeError("Invalid callback");
    props = p;
    label.textContent = p.label;
    if (!composing && "value" in next && input.value !== p.value) input.value = p.value;
    input.disabled = Boolean(p.disabled);
    input.placeholder = p.placeholder;
    input.setAttribute("aria-invalid", String(Boolean(p.error)));
    help.textContent = p.error || p.help;
    help.hidden = !help.textContent;
    if (help.hidden) input.removeAttribute("aria-describedby");
    else input.setAttribute("aria-describedby", id + "-help");
    element.className = "if-ui-field" + (p.error ? " if-ui-field--invalid" : "");
  }
  update(initial);
  scope.listen(input, "compositionstart", () => { composing = true; });
  scope.listen(input, "compositionend", () => { composing = false; props.onChange?.(input.value); });
  scope.listen(input, "input", event => { if (!composing && !event.isComposing) props.onChange?.(input.value); });
  return { element, input, update, destroy() { if (scope.disposed) return; try { scope.dispose(); } finally { element.remove(); props = {}; input.value = ""; } } };
}

export function createSearchField(props, doc) {
  return createField({ ...props, type: "search" }, doc);
}
