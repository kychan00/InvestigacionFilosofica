import { createElement } from "../dom/elements.js";
import { createScopeLifecycle } from "../lifecycle/scope.js";
import { createButton } from "./button.js";

const defaults = {
  loading: ["Cargando", "Consultando el contenido."],
  empty: ["Todavía no hay contenido", "Puede comenzar cuando quiera."],
  error: ["No se pudo completar la operación", "Intente nuevamente."],
  offline: ["Sin conexión", "Compruebe su conexión."],
  ready: ["", ""]
};

export function createStateView(initial = {}, doc = globalThis.document) {
  const scope = createScopeLifecycle();
  const title = createElement("strong", { className: "if-ui-state-title" }, doc);
  const message = createElement("p", { className: "if-ui-state-message" }, doc);
  const announcement = createElement("div", { attrs: { role: "status", "aria-live": "polite", "aria-atomic": true }, children: [title, message] }, doc);
  const retry = createButton({ label: "Reintentar" }, doc);
  const element = createElement("section", { className: "if-ui-state", children: [announcement, retry.element] }, doc);
  let props = {};
  function update(next = {}) {
    if (scope.disposed) return;
    const p = { state: "empty", ...props, ...next };
    if (!Object.hasOwn(defaults, p.state)) throw new TypeError("Invalid state");
    if (p.onRetry != null && typeof p.onRetry !== "function") throw new TypeError("Invalid retry");
    const heading = p.title ?? defaults[p.state][0], detail = p.message ?? defaults[p.state][1];
    if (typeof heading !== "string" || typeof detail !== "string") throw new TypeError("Expected state text");
    props = p;
    element.hidden = p.state === "ready";
    element.className = "if-ui-state if-ui-state--" + p.state;
    title.textContent = heading;
    message.textContent = detail;
    retry.element.hidden = !(["error", "offline"].includes(p.state) && p.onRetry);
    retry.update({ onPress: p.onRetry, disabled: p.state === "loading" || !p.onRetry });
  }
  update(initial);
  return { element, update, destroy() { if (scope.disposed) return; try { scope.dispose(); } finally { retry.destroy(); element.remove(); props = {}; } } };
}
