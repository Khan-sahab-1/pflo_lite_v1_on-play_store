/**
 * "kg" -> "Kg", "cubic meter" -> "Cubic Meter", "unit(s)" -> "Unit(s)".
 * Only the first letter of each word is changed; the rest is kept as typed.
 */
export function capitalizeWords(text) {
  if (text === null || text === undefined) return text;
  return String(text)
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/(^|\s)(\S)/g, (_m, sp, ch) => sp + ch.toUpperCase());
}

/** Display name for a Unit of Measure value (string, {name} record or {label} option). */
export function uomLabel(uom, fallback = 'Units') {
  if (uom === null || uom === undefined || uom === '') return fallback;
  const raw = typeof uom === 'object' ? uom.name ?? uom.label : uom;
  return raw ? capitalizeWords(raw) : fallback;
}
