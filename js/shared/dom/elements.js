// Small, deliberately restricted DOM factory. Caller-supplied Nodes are trusted.
const TAGS = new Set("a article aside blockquote button dd div dialog dl dt em fieldset footer form h1 h2 h3 h4 header hr input label legend li main nav ol option output p section select small span strong textarea time ul".split(" "));
const COMMON = new Set("id role title lang dir tabindex".split(" "));
const BOOLEAN = new Set("disabled hidden checked required multiple selected readonly open inert".split(" "));
const ATTRS = new Set("name value placeholder for min max step maxlength minlength rows cols autocomplete inputmode datetime".split(" "));
const TYPES = {
  button: new Set(["button", "submit", "reset"]),
  input: new Set(["text", "search", "checkbox", "radio", "number", "email", "password", "date"])
};

export function safeHttpUrl(value, base) {
  if (typeof value !== "string" || !value || value !== value.trim() ||
      /[\u0000-\u0020\u007f\\]/u.test(value) || value.startsWith("//")) {
    throw new TypeError("Invalid URL");
  }
  let url;
  if (base === undefined) {
    url = new URL(value);
  } else {
    const trustedBase = safeHttpUrl(base);
    url = new URL(value, trustedBase);
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new TypeError("Unsupported URL");
  }
  return url.href;
}

function applyAttribute(element, tag, name, value, base) {
  if (name === "href" && tag === "a") {
    if (value != null) element.setAttribute(name, safeHttpUrl(value, base));
    return;
  }
  if (name === "type" && TYPES[tag]) {
    if (!TYPES[tag].has(value)) throw new TypeError("Unsupported control type");
    element.setAttribute(name, value);
    return;
  }
  if (BOOLEAN.has(name)) {
    if (typeof value !== "boolean") throw new TypeError("Expected boolean attribute");
    if (value) element.setAttribute(name, "");
    else element.removeAttribute(name);
    return;
  }
  if (!COMMON.has(name) && !ATTRS.has(name) && !/^aria-[a-z][a-z0-9-]*$/.test(name)) {
    throw new TypeError("Unsupported attribute");
  }
  if (value == null) return;
  if (!["string", "number", "boolean"].includes(typeof value)) {
    throw new TypeError("Expected scalar attribute");
  }
  element.setAttribute(name, String(value));
}

/**
 * Strings/numbers are always text. Nodes must be constructed by trusted code;
 * this is not an HTML sanitizer or a security boundary for arbitrary Nodes.
 * Relative links require an explicit trusted HTTP(S) base.
 */
export function createElement(tag, {
  text, className = "", attrs = {}, children = [], base
} = {}, doc = globalThis.document) {
  if (!TAGS.has(tag)) throw new TypeError("Unsupported element");
  if (!doc || typeof doc.createElement !== "function") throw new TypeError("Document required");
  if (!Array.isArray(children) || (text != null && children.length)) {
    throw new TypeError("Use either text or children");
  }
  if (typeof className !== "string") throw new TypeError("Expected class string");
  if (text != null && !["string", "number"].includes(typeof text)) {
    throw new TypeError("Expected text");
  }
  const element = doc.createElement(tag);
  if (className) element.className = className;
  if (tag === "button") element.setAttribute("type", "button");
  for (const [name, value] of Object.entries(attrs)) {
    applyAttribute(element, tag, name, value, base);
  }
  if (text != null) element.textContent = String(text);
  for (const child of children) {
    if (typeof child === "string" || typeof child === "number") {
      element.appendChild(doc.createTextNode(String(child)));
    } else if (child && child.ownerDocument === doc) {
      // appendChild also enforces the native Node contract in browsers.
      element.appendChild(child);
    } else {
      throw new TypeError("Expected text or a trusted Node from this document");
    }
  }
  return element;
}
