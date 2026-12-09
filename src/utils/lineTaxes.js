/**
 * Several taxes per document line (Odoo tax_ids), e.g. CGST 9% + SGST 9%.
 *
 * A line keeps `taxes: [{ id, name, rate, amountType }]` and the derived fields
 * the screens already use: taxId (first), taxIds, taxRate (sum of % / 100) and
 * taxName ("CGST 9% + SGST 9%"). The server recomputes every amount (group,
 * fixed and price-included taxes included); the app only previews.
 */

/** One tax record (from /taxes or a line's taxDetails) as a line tax. */
export function toLineTax(t) {
  if (!t) return null;
  const id = t.id || t.taxId;
  if (!id) return null;
  const amount = Number(t.rate ?? t.amount) || 0;
  return {
    id,
    name: t.name || (amount ? `${amount}%` : 'Tax'),
    rate: amount,
    amountType: t.amountType || 'percent',
  };
}

/** Derived line fields for a list of line taxes. */
export function lineTaxState(taxes) {
  const list = [];
  for (const t of taxes || []) {
    const x = toLineTax(t);
    if (x && !list.some(e => e.id === x.id)) list.push(x);
  }
  const pct = list.filter(t => t.amountType === 'percent').reduce((s, t) => s + t.rate, 0);
  return {
    taxes: list,
    taxIds: list.map(t => t.id),
    taxId: list[0]?.id || null,
    taxRate: pct / 100,
    taxName: list.length ? list.map(t => t.name).join(' + ') : null,
  };
}

/** Line taxes of a line coming from the server (taxDetails, else taxIds + tax). */
export function lineTaxesFromServer(l) {
  if (!l) return lineTaxState([]);
  const details = Array.isArray(l.taxDetails) ? l.taxDetails : [];
  if (details.length) {
    // Group taxes are stored as their children: show the children.
    return lineTaxState(details.map(d => ({ id: d.taxId, name: d.name, rate: d.rate, amountType: d.amountType })));
  }
  if (Array.isArray(l.taxes) && l.taxes.length) return lineTaxState(l.taxes);
  if (l.tax) return lineTaxState([l.tax]);
  if (l.taxId) return lineTaxState([{ id: l.taxId, name: l.taxName || 'Tax', rate: (Number(l.taxRate) || 0) * 100 }]);
  return lineTaxState([]);
}

/** Adds the tax to the line, or removes it if it is already there (multi-select picker). */
export function toggleLineTax(line, rec) {
  const t = toLineTax(rec);
  if (!t) return line;
  const current = line.taxes || lineTaxesFromServer(line).taxes;
  const exists = current.some(x => x.id === t.id);
  return { ...line, ...lineTaxState(exists ? current.filter(x => x.id !== t.id) : [...current, t]) };
}

/** Preview of a line's tax: percent taxes on the taxable amount + fixed taxes per unit. */
export function previewLineTax(line, taxable, quantity) {
  const list = line.taxes || [];
  if (!list.length) return taxable * (Number(line.taxRate) || 0);
  return list.reduce(
    (s, t) => s + (t.amountType === 'fixed' ? (Number(quantity) || 0) * t.rate : taxable * (t.rate / 100)),
    0,
  );
}

/** What to send for a line: taxIds (several), plus taxId for older servers. */
export function lineTaxPayload(line) {
  const ids = line.taxIds || (line.taxId ? [line.taxId] : []);
  return { taxIds: ids, taxId: ids[0] || undefined };
}

/** Short label: "CGST 9% + SGST 9% (18%)". */
export function lineTaxLabel(line) {
  if (!line.taxName) return null;
  const pct = Math.round((Number(line.taxRate) || 0) * 10000) / 100;
  return pct ? `${line.taxName} (${pct}%)` : line.taxName;
}
