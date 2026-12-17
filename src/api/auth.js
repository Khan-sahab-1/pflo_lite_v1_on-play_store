import client from './client';

export const authApi = {
  // started by jamshed ali - 2026-12-17 pass optional companyId for super-admin login
  login: async (email, password, companyId) => {
    const payload = { email, password };
    if (companyId) payload.companyId = companyId;
    const { data } = await client.post('/auth/login', payload);
    return data; // { accessToken, user } or { requiresCompanySelection, companies }
  },
  // end by jamshed ali - 2026-12-17

  signup: async (dto) => {
    const { data } = await client.post('/auth/signup', dto);
    return data; // { accessToken, user }
  },

  getCompaniesList: async () => {
    const { data } = await client.get('/companies/public-list');
    return data; // [{ id, name, code, companyType, city, state }]
  },

  getRegistrationOptions: async () => {
    const { data } = await client.get('/companies/registration-options');
    return data; // { companyTypes: [{ key, label }], defaultCompanyType }
  },

  me: async () => {
    const { data } = await client.get('/users/me');
    return data;
  },
};
