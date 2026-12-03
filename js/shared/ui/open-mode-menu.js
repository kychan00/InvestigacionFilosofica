import { createElement } from "../dom/elements.js";
import { createScopeLifecycle } from "../lifecycle/scope.js";

export const OPEN_MODES = Object.freeze(["inline", "side", "modal", "full"]);
const labels = Object.freeze({ inline: "Aquí mismo", side: "Panel derecho", modal: "Ventana emergente", full: "Página completa" });

export function normalizeModes(modes) {
  if (!Array.isArray(modes) || !modes.length || modes.some(m => !OPEN_MODES.includes(m))) throw new TypeError("Invalid presentation modes");
  return [...new Set(modes)];
}

// Native select: no custom popup, focus trap or hover requirement.
export function createOpenModeMenu(initial = {}, doc = globalThis.document) {
  const scope = createScopeLifecycle();
  const select = createElement("select", { className: "if-ui-input", attrs: { "aria-label": "Abrir en" } }, doc);
  const label = createElement("label", { className: "if-ui-mode-menu", children: ["Abrir en", select] }, doc);
  let props = {};
  function update(next = {}) {
    if (scope.disposed) return;
    const p = { modes: OPEN_MODES, requestedMode: "inline", disabled: false, ...props, ...next };
    const modes = normalizeModes(p.modes);
    if (!modes.includes(p.requestedMode)) throw new TypeError("Unsupported requested mode");
    if (p.onChange != null && typeof p.onChange !== "function") throw new TypeError("Invalid callback");
    if (modes.join() !== props.modes?.join()) {
      select.replaceChildren(...modes.map(mode => createElement("option", { text: labels[mode], attrs: { value: mode } }, doc)));
    }
    props = { ...p, modes };
    select.value = p.requestedMode;
    select.disabled = Boolean(p.disabled || modes.length < 2);
  }
  update(initial);
  scope.listen(select, "change", () => {
    const requested = select.value;
    // Controlled: display last accepted request until the host updates it.
    select.value = props.requestedMode;
    if (!select.disabled && props.modes.includes(requested)) props.onChange?.(requested);
  });
  return { element: label, select, update, destroy() { if (scope.disposed) return; scope.dispose(); label.remove(); props = {}; } };
}
