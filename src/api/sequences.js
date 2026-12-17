// code start by jamshed ali - Sequences API client & Odoo-style formatting helpers
import client from './client';

export const MAX_SEQUENCE_LENGTH = 16;

export const SEQUENCE_MODELS = [
  {
    value: 'sales_order',
    label: 'Sales Order',
    defaultCode: 'sale.order',
    defaultPrefix: 'SO/%(year)s/',
  },
  {
    value: 'purchase_order',
    label: 'Purchase Order',
    defaultCode: 'purchase.order',
    defaultPrefix: 'PO/%(year)s/',
  },
  {
    value: 'customer_invoice',
    label: 'Customer Invoice',
    defaultCode: 'customer.invoice',
    defaultPrefix: 'INV/%(year)s/',
  },
  {
    value: 'credit_note',
    label: 'Credit Note',
    defaultCode: 'credit.note',
    defaultPrefix: 'RINV/%(year)s/',
  },
  {
    value: 'vendor_bill',
    label: 'Vendor Bill',
    defaultCode: 'vendor.bill',
    defaultPrefix: 'BILL/%(year)s/',
  },
  {
    value: 'debit_note',
    label: 'Debit Note',
    defaultCode: 'debit.note',
    defaultPrefix: 'DN/%(year)s/',
  },
  {
    value: 'journal_entry',
    label: 'Journal Entry',
    defaultCode: 'account.move',
    defaultPrefix: 'JRN/%(year)s/',
  },
  {
    value: 'stock_picking',
    label: 'Stock Transfer',
    defaultCode: 'stock.picking',
    defaultPrefix: 'WH/%(year)s/',
  },
  {
    value: 'crm_lead',
    label: 'CRM Lead',
    defaultCode: 'crm.lead',
    defaultPrefix: 'LD/%(finyear)s/',
  },
];

export const SEQUENCE_RESET_MODES = [
  { value: 'none', label: 'None (Continuous)' },
  { value: 'financial_year', label: 'Financial Year (Apr–Mar)' },
  { value: 'calendar_year', label: 'Calendar Year (Jan–Dec)' },
  { value: 'monthly', label: 'Monthly' },
];

export const SEQUENCE_IMPLEMENTATIONS = [
  { value: 'no_gap', label: 'No gap' },
  { value: 'standard', label: 'Standard' },
];

export const SEQUENCE_PLACEHOLDERS = [
  { token: '%(year)s', meaning: '4-digit year (e.g. 2026)' },
  { token: '%(y)s', meaning: '2-digit year (e.g. 26)' },
  { token: '%(month)s', meaning: '2-digit month (01–12)' },
  { token: '%(day)s', meaning: '2-digit day (01–31)' },
  { token: '%(finyear)s', meaning: 'Financial year (e.g. 26-27)' },
  { token: '%(ccode)s', meaning: 'Company code prefix' },
];

export function getModelLabel(modelValue) {
  return (
    SEQUENCE_MODELS.find(m => m.value === modelValue)?.label ||
    modelValue ||
    '—'
  );
}

export function getResetLabel(resetValue) {
  return (
    SEQUENCE_RESET_MODES.find(r => r.value === resetValue)?.label ||
    resetValue ||
    'None'
  );
}

function getFinancialYearLabel(date) {
  const m = date.getMonth() + 1; // 1..12
  const y = date.getFullYear();
  const startYr = m >= 4 ? y : y - 1;
  const endYr = startYr + 1;
  return `${String(startYr).slice(-2)}-${String(endYr).slice(-2)}`;
}

function applyLegend(template = '', date = new Date(), companyCode = 'CO') {
  if (!template) return '';
  const yyyy = String(date.getFullYear());
  const yy = yyyy.slice(-2);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const fy = getFinancialYearLabel(date);

  return String(template)
    .replace(/%\(year\)s/g, yyyy)
    .replace(/%\(y\)s/g, yy)
    .replace(/%\(month\)s/g, mm)
    .replace(/%\(day\)s/g, dd)
    .replace(/%\(finyear\)s/g, fy)
    .replace(/%\(ccode\)s/g, companyCode || 'CO');
}

export function formatSequencePreview(seq = {}, companyCode = 'CO', date = new Date()) {
  const size = Math.max(1, Math.min(12, Number(seq.sequenceSize) || 5));
  const nextNum = Math.max(1, Number(seq.nextNumber) || 1);
  const padded = String(nextNum).padStart(size, '0');
  const prefix = applyLegend(seq.prefix || '', date, companyCode);
  const suffix = applyLegend(seq.suffix || '', date, companyCode);
  return `${prefix}${padded}${suffix}`;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toIsoDate(year, month1Based, day) {
  return `${year}-${pad2(month1Based)}-${pad2(day)}`;
}

/**
 * Generates standard Odoo-style date range rows according to reset mode.
 */
export function buildDefaultDateRanges(resetMode, baseDate = new Date()) {
  const yr = baseDate.getFullYear();
  const mo = baseDate.getMonth() + 1;

  if (resetMode === 'financial_year') {
    const startYr = mo >= 4 ? yr : yr - 1;
    return [
      {
        fromDate: toIsoDate(startYr, 4, 1),
        toDate: toIsoDate(startYr + 1, 3, 31),
        nextNumber: 1,
      },
      {
        fromDate: toIsoDate(startYr + 1, 4, 1),
        toDate: toIsoDate(startYr + 2, 3, 31),
        nextNumber: 1,
      },
    ];
  }

  if (resetMode === 'calendar_year') {
    return [
      {
        fromDate: toIsoDate(yr, 1, 1),
        toDate: toIsoDate(yr, 12, 31),
        nextNumber: 1,
      },
      {
        fromDate: toIsoDate(yr + 1, 1, 1),
        toDate: toIsoDate(yr + 1, 12, 31),
        nextNumber: 1,
      },
    ];
  }

  if (resetMode === 'monthly') {
    const startYr = mo >= 4 ? yr : yr - 1;
    const ranges = [];
    for (let i = 0; i < 12; i += 1) {
      const m = ((3 + i) % 12) + 1; // Apr(4)..Mar(3)
      const y = m >= 4 ? startYr : startYr + 1;
      const lastDay = new Date(y, m, 0).getDate();
      ranges.push({
        fromDate: toIsoDate(y, m, 1),
        toDate: toIsoDate(y, m, lastDay),
        nextNumber: 1,
      });
    }
    return ranges;
  }

  // Fallback for 'none': single current FY row
  const startYr = mo >= 4 ? yr : yr - 1;
  return [
    {
      fromDate: toIsoDate(startYr, 4, 1),
      toDate: toIsoDate(startYr + 1, 3, 31),
      nextNumber: 1,
    },
  ];
}

export const sequencesApi = {
  list: async (params = {}) => (await client.get('/sequences', { params })).data,
  get: async id => (await client.get(`/sequences/${id}`)).data,
  create: async payload => (await client.post('/sequences', payload)).data,
  update: async (id, payload) =>
    (await client.patch(`/sequences/${id}`, payload)).data,
  remove: async id => (await client.delete(`/sequences/${id}`)).data,
};
// code end by jamshed ali
