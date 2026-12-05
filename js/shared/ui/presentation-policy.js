import { normalizeModes } from "./open-mode-menu.js";
import { resolveSplitLayout } from "./split-pane.js";

// Pure policy; no UA sniffing. A compact fallback never rewrites preference.
export function resolvePresentation({ requestedMode, supportedModes, width = 0, modalAvailable = true, inlineAvailable = true }) {
  const modes = normalizeModes(supportedModes);
  if (!modes.includes(requestedMode)) return null;
  const fits = resolveSplitLayout(width) === "split";
  const available = mode => modes.includes(mode) &&
    (mode !== "side" || fits) &&
    (mode !== "modal" || modalAvailable) &&
    (mode !== "inline" || inlineAvailable);
  if (available(requestedMode)) return requestedMode;
  return ["full", "modal", "inline", "side"].find(available) ?? null;
}
