/**
 * HTML escaping for the template-string rendering style used across components.
 *
 * Every dynamic string that lands in an `innerHTML` template must pass through
 * `esc()` first. Without it, any product copy containing a double quote breaks
 * out of its attribute — the address placeholder used to render as
 * `Search address, e.g. ` plus a stray attribute.
 */
const ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch])
}
