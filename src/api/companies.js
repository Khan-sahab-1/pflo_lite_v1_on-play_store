import client from './client';

// code start by jamshed ali - Company profile API for Settings -> Company tab
export const companiesApi = {
  getMe: async () => (await client.get('/companies/me')).data,
  updateMe: async payload => (await client.patch('/companies/me', payload)).data,
  getRegistrationOptions: async () =>
    (await client.get('/companies/registration-options')).data,
};
// code end by jamshed ali
