import client from './client';

export const salesApi = {
  getStats: async () => {
    const { data } = await client.get('/sales/stats');
    return data;
  },

  getOrders: async ({ search, state, limit } = {}) => {
    const params = {};
    if (search) params.search = search;
    if (state && state !== 'all') params.state = state;
    if (limit) params.limit = limit;

    const { data } = await client.get('/sales/orders', { params });
    return data;
  },

  getOrderDetail: async id => {
    const { data } = await client.get(`/sales/orders/${id}`);
    return data;
  },

  createOrder: async payload => {
    const { data } = await client.post('/sales/orders', payload);
    return data;
  },

  updateOrder: async (id, payload) => {
    const { data } = await client.patch(`/sales/orders/${id}`, payload);
    return data;
  },

  sendForApproval: async id => {
    const { data } = await client.post(`/sales/orders/${id}/send-for-approval`);
    return data;
  },

  approveOrder: async (id, { gstinWarningProceed = false } = {}) => {
    const { data } = await client.post(`/sales/orders/${id}/approve`, { gstinWarningProceed });
    return data;
  },

  confirmOrder: async (id, { gstinWarningProceed = false } = {}) => {
    const { data } = await client.post(`/sales/orders/${id}/confirm`, { gstinWarningProceed });
    return data;
  },

  deliverGoods: async id => {
    const { data } = await client.post(`/sales/orders/${id}/deliver-goods`);
    return data;
  },

  createInvoice: async (id, payload = {}) => {
    const { data } = await client.post(`/sales/orders/${id}/create-invoice`, payload);
    return data;
  },

  cancelOrder: async id => {
    const { data } = await client.post(`/sales/orders/${id}/cancel`);
    return data;
  },
};

export const customerInvoicesApi = {
  list: async ({ state, search, limit } = {}) => {
    const params = {};
    if (state && state !== 'all') params.state = state;
    if (search) params.search = search;
    if (limit) params.limit = limit;
    const { data } = await client.get('/customer-invoices', { params });
    return data;
  },

  getStats: async () => {
    const { data } = await client.get('/customer-invoices/stats');
    return data;
  },

  getById: async id => {
    const { data } = await client.get(`/customer-invoices/${id}`);
    return data;
  },

  create: async payload => {
    const { data } = await client.post('/customer-invoices', payload);
    return data;
  },

  update: async (id, payload) => {
    const { data } = await client.patch(`/customer-invoices/${id}`, payload);
    return data;
  },

  validate: async id => {
    const { data } = await client.patch(`/customer-invoices/${id}/validate`);
    return data;
  },

  registerPayment: async (id, payload) => {
    const { data } = await client.post(`/customer-invoices/${id}/register-payment`, payload);
    return data;
  },

  /** "Cancel Invoice": reason is required, remarks optional. */
  cancel: async (id, { reason, remarks } = {}) => {
    const { data } = await client.patch(`/customer-invoices/${id}/cancel`, { reason, remarks });
    return data;
  },

  /** Credit note Confirm (Product Wise): creates the Receipt At Gate (Sales Return). */
  confirmCreditNote: async id => {
    const { data } = await client.patch(`/customer-invoices/${id}/confirm`);
    return data;
  },

  /** Reset to Draft (only for a cancelled invoice). */
  resetToDraft: async id => {
    const { data } = await client.patch(`/customer-invoices/${id}/draft`);
    return data;
  },

  /** E-Way Bill No (12 digits): draft or validated invoice. */
  setEwayBill: async (id, ewayBillNo) => {
    const { data } = await client.patch(`/customer-invoices/${id}/eway-bill`, { ewayBillNo });
    return data;
  },

  /** E-Invoice JSON (IRP schema 1.1) to upload on the e-invoice portal. */
  getEInvoice: async id => {
    const { data } = await client.get(`/customer-invoices/${id}/e-invoice`);
    return data;
  },

  /** Save IRN / Ack No / Ack Date / signed QR, or { status: 'cancelled' }. */
  saveEInvoice: async (id, payload) => {
    const { data } = await client.patch(`/customer-invoices/${id}/e-invoice`, payload);
    return data;
  },

  /**
   * Odoo "Add Credit Note" wizard (Refund Method: Create a draft credit note).
   * payload: { reason, date }. Returns { creditNote, originalInvoice }; the credit note is a draft.
   */
  createCreditNote: async (id, payload) => {
    const { data } = await client.post(`/customer-invoices/${id}/credit-note`, payload);
    return data;
  },
};
