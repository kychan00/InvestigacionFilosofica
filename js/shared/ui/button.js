import { createElement } from "../dom/elements.js";
import { createScopeLifecycle } from "../lifecycle/scope.js";

const variants = new Set(["primary", "secondary", "ghost", "danger"]);

export function createButton(initial = {}, doc = globalThis.document) {
  const scope = createScopeLifecycle();
  const icon = createElement("span", { className: "if-ui-button-icon", attrs: { "aria-hidden": true } }, doc);
  const label = createElement("span", { className: "if-ui-button-label" }, doc);
  const busy = createElement("span", { className: "if-ui-button-busy", text: "…", attrs: { "aria-hidden": true, hidden: true } }, doc);
  const element = createElement("button", { className: "if-ui-button", children: [icon, label, busy] }, doc);
  let props = {};
  function update(next = {}) {
    if (scope.disposed) return;
    const p = { variant: "secondary", disabled: false, busy: false, iconOnly: false, ...props, ...next };
    if (!variants.has(p.variant) || typeof p.label !== "string" || !p.label.trim()) throw new TypeError("Valid variant and label required");
    if (p.icon != null && typeof p.icon !== "string") throw new TypeError("Icon must be a text glyph");
    if (p.iconOnly && !p.icon) throw new TypeError("Icon required");
    if (p.onPress != null && typeof p.onPress !== "function") throw new TypeError("Invalid callback");
    props = p;
    element.className = "if-ui-button if-ui-button--" + p.variant + (p.iconOnly ? " if-ui-button--icon" : "");
    element.disabled = Boolean(p.disabled || p.busy);
    element.setAttribute("aria-busy", String(Boolean(p.busy)));
    element.setAttribute("aria-label", p.label);
    label.textContent = p.label;
    label.hidden = Boolean(p.iconOnly);
    icon.textContent = p.icon || "";
    icon.hidden = !p.icon;
    busy.hidden = !p.busy;
  }
  update(initial);
  scope.listen(element, "click", event => {
    if (!element.disabled) props.onPress?.(event);
  });
  return { element, update, destroy() { if (scope.disposed) return; try { scope.dispose(); } finally { element.remove(); props = {}; } } };
}

export function createIconButton(props, doc) {
  const instance = createButton({ ...props, iconOnly: true }, doc);
  return { ...instance, update(next) { instance.update({ ...next, iconOnly: true }); } };
}
