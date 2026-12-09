import { todayIso } from './dateUtils';

/**
 * Taxes an HSN code applies today, as picker values ({ id, label }).
 * Mirrors the server (src/hsn-codes/hsn-tax.util.ts): per scope, only rows with
 * From Date <= today count, and only the latest From Date among them wins.
 */
export function hsnTaxesForToday(hsn, date = todayIso()) {
  const lines = Array.isArray(hsn?.taxLines) ? hsn.taxLines : [];
  const pick = use => {
    const rows = lines.filter(
      l => l.tax && l.tax.active !== false && l.tax.typeTaxUse === use && String(l.fromDate) <= date,
    );
    if (!rows.length) return [];
    const latest = rows.reduce((m, l) => (String(l.fromDate) > m ? String(l.fromDate) : m), '');
    const seen = new Set();
    return rows
      .filter(l => String(l.fromDate) === latest && !seen.has(l.tax.id) && seen.add(l.tax.id))
      .map(l => ({ id: l.tax.id, label: l.tax.name }));
  };
  return { salesTaxIds: pick('sale'), purchaseTaxIds: pick('purchase') };
}
