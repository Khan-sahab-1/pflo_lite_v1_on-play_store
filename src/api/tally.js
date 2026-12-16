import client from './client';

/** Query params for validate / export; empty values are left out. */
const exportParams = ({ mode = 'all', fromDate, toDate, tallyCompanyName } = {}) => {
  const params = { mode };
  if (fromDate) params.fromDate = fromDate;
  if (toDate) params.toDate = toDate;
  if (tallyCompanyName?.trim()) params.tallyCompanyName = tallyCompanyName.trim();
  return params;
};

/** Tally integration, phase 1: product masters (units, stock groups, stock items) as an import XML. */
export const tallyApi = {
  /** { companyId, tallyCompanyName, tallyGodownName, tallyUrl } of the logged-in company. */
  getSettings: async () => {
    const { data } = await client.get('/tally/settings');
    return data;
  },

  updateSettings: async payload => {
    const { data } = await client.patch('/tally/settings', payload);
    return data;
  },

  /**
   * Dry run: counts, what will be sent, and skipped products with their reasons.
   * options: { mode: 'all' | 'not_migrated', fromDate, toDate (YYYY-MM-DD), tallyCompanyName }
   */
  validateProductMasters: async (options = {}) => {
    const { data } = await client.get('/tally/validate/product-masters', { params: exportParams(options) });
    return data;
  },

  /** Generates the import file. Returns { xml, runId, fileName }. Same options as validate. */
  exportProductMasters: async (options = {}) => {
    const response = await client.post('/tally/export/product-masters', {}, {
      params: exportParams(options),
      responseType: 'text',
      transformResponse: body => body, // keep the XML as a string
      timeout: 60000,
    });
    const disposition = response.headers?.['content-disposition'] || '';
    const fileName = /filename="([^"]+)"/.exec(disposition)?.[1] || 'tally-product-masters.xml';
    return {
      xml: typeof response.data === 'string' ? response.data : String(response.data ?? ''),
      runId: response.headers?.['x-tally-export-run-id'] || null,
      fileName,
    };
  },

  // code start by jamshed ali - Accounting Masters (Account Groups -> Ledgers) Tally validate & export API
  validateAccountMasters: async (options = {}) => {
    const { data } = await client.get('/tally/validate/account-masters', { params: exportParams(options) });
    return data;
  },

  exportAccountMasters: async (options = {}) => {
    const response = await client.post('/tally/export/account-masters', {}, {
      params: exportParams(options),
      responseType: 'text',
      transformResponse: body => body,
      timeout: 60000,
    });
    const disposition = response.headers?.['content-disposition'] || '';
    const fileName = /filename="([^"]+)"/.exec(disposition)?.[1] || 'tally-account-masters.xml';
    return {
      xml: typeof response.data === 'string' ? response.data : String(response.data ?? ''),
      runId: response.headers?.['x-tally-export-run-id'] || null,
      fileName,
    };
  },

  validateVouchers: async (options = {}) => {
    const { data } = await client.get('/tally/validate/vouchers', { params: exportParams(options) });
    return data;
  },

  exportVouchers: async (options = {}) => {
    const response = await client.post('/tally/export/vouchers', {}, {
      params: exportParams(options),
      responseType: 'text',
      transformResponse: body => body,
      timeout: 60000,
    });
    const disposition = response.headers?.['content-disposition'] || '';
    const fileName = /filename="([^"]+)"/.exec(disposition)?.[1] || 'tally-vouchers.xml';
    return {
      xml: typeof response.data === 'string' ? response.data : String(response.data ?? ''),
      runId: response.headers?.['x-tally-export-run-id'] || null,
      fileName,
    };
  },
  // code end by jamshed ali

  listExports: async ({ page = 1, limit = 20 } = {}) => {
    const { data } = await client.get('/tally/exports', { params: { page, limit } });
    return data; // { data, total, page, limit, totalPages }
  },

  /** The file was imported in Tally: marks its records as created in Tally. */
  confirmExport: async id => {
    const { data } = await client.post(`/tally/exports/${id}/confirm`);
    return data;
  },
};

/** Error text from an export call: responseType 'text' leaves the JSON error body as a string. */
export const tallyErrorMessage = error => {
  let data = error?.response?.data;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch (_) {
      return data || error?.message || 'Something went wrong';
    }
  }
  if (!data) return error?.message || 'Something went wrong';
  const message = data.message;
  if (Array.isArray(message)) return message.join('\n');
  if (message && typeof message === 'object') return message.message || 'Something went wrong';
  return message || 'Something went wrong';
};

/** "Data Transfer" options, like Odoo's Tally wizard. */
export const EXPORT_MODES = [
  { key: 'all', label: 'All Data', hint: 'Every product that passes the checks' },
  {
    key: 'not_migrated',
    label: 'Not Migrated Data',
    hint: 'Only products not yet marked as imported in Tally',
  },
];

export const EXPORT_MODE_LABELS = {
  all: 'All Data',
  not_migrated: 'Not Migrated Data',
  changed: 'Only new / changed',
};
