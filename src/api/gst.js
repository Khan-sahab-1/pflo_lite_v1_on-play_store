import client from './client';

/** Company GST settings and GST report (Odoo res.company GST fields / GSTR-1 & tax report). */
export const gstApi = {
  getSettings: async () => (await client.get('/companies/me/gst-settings')).data,
  saveSettings: async payload => (await client.patch('/companies/me/gst-settings', payload)).data,
  report: async (from, to) => (await client.get('/taxes/gst-report', { params: { from, to } })).data,
};
