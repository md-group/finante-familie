const FORMULA_PREFIX = /^[\u0000-\u0020\uFEFF]*[=+\-@]/;

export function quoteCsvText(value) {
  const text = String(value);
  const safeText = FORMULA_PREFIX.test(text) ? "'" + text : text;
  return '"' + safeText.replace(/"/g, '""') + '"';
}
