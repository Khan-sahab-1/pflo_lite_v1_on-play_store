import client from './client';

/** Manual journal entries (account.move with moveType = 'entry'). */
export const journalEntriesApi = {
  list: async ({ state, moveType, moveTypes, journalId, search, dateFrom, dateTo, page = 1, limit = 30 } = {}) => {
    const params = { page, limit };
    if (state && state !== 'all') params.state = state;
    if (moveType && moveType !== 'all') params.moveType = moveType;
    if (moveTypes?.length) params.moveTypes = moveTypes.join(',');
    if (journalId) params.journalId = journalId;
    if (search) params.search = search;
    if (dateFrom) params.dateFrom = dateFrom;
    if (dateTo) params.dateTo = dateTo;
    const { data } = await client.get('/account-moves', { params });
    return data; // { items, total, page, limit, totalPages }
  },

  /** Unpaid posted invoices / bills of a partner, for a line's "Against Ref". */
  openDocuments: async partnerId => {
    const { data } = await client.get('/account-moves/open-documents', { params: { partnerId } });
    return Array.isArray(data) ? data : []; // [{ kind, moveId, number, date, amountTotal, residual }]
  },

  get: async id => {
    const { data } = await client.get(`/account-moves/${id}`);
    return data;
  },

  create: async payload => {
    const { data } = await client.post('/account-moves', payload);
    return data;
  },

  update: async (id, payload) => {
    const { data } = await client.patch(`/account-moves/${id}`, payload);
    return data;
  },

  post: async id => {
    const { data } = await client.post(`/account-moves/${id}/post`);
    return data;
  },

  resetToDraft: async id => {
    const { data } = await client.post(`/account-moves/${id}/reset-to-draft`);
    return data;
  },

  cancel: async id => {
    const { data } = await client.post(`/account-moves/${id}/cancel`);
    return data;
  },

  reverse: async (id, payload = {}) => {
    const { data } = await client.post(`/account-moves/${id}/reverse`, payload);
    return data;
  },

  remove: async id => {
    const { data } = await client.delete(`/account-moves/${id}`);
    return data;
  },
};

export const MOVE_TYPE_LABELS = {
  entry: 'Journal Entry',
  in_invoice: 'Vendor Bill',
  out_invoice: 'Customer Invoice',
  out_refund: 'Credit Note',
  in_refund: 'Vendor Refund',
  in_payment: 'Vendor Payment',
  out_payment: 'Customer Payment',
};

export const isDraftName = name => !name || String(name).startsWith('DRAFT/');

export const displayMoveName = move =>
  isDraftName(move?.name) ? 'Draft Entry' : move?.name;

export const formatDateTime = value => {
  if (!value) return '';
  const d = new Date(value);
  if (isNaN(d.getTime())) return String(value);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  let h = d.getHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}, ${h}:${min} ${ampm}`;
};

export const formatAmount = value =>
  `₹${Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
