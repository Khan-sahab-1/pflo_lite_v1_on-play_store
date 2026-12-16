import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL, STORAGE_KEYS } from '../config/config';

const client = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

// Called by AuthContext when the user logs out or a 401 is hit, so screens
// can be redirected back to Login without every call site knowing about auth.
let onUnauthorized = () => {};
export const setOnUnauthorized = fn => {
  onUnauthorized = fn;
};

/**
 * Auth headers for the current session. Also used outside axios, e.g. by
 * <Image source={{ uri, headers }} /> to load protected product images.
 */
export const getAuthHeaders = async () => {
  const [token, userJson] = await Promise.all([
    AsyncStorage.getItem(STORAGE_KEYS.TOKEN),
    AsyncStorage.getItem(STORAGE_KEYS.USER),
  ]);
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (userJson) {
    try {
      const user = JSON.parse(userJson);
      if (user?.companyId) {
        headers['x-company-id'] = user.companyId;
      }
    } catch (_) {}
  }
  return headers;
};

client.interceptors.request.use(async config => {
  Object.assign(config.headers, await getAuthHeaders());
  return config;
});

client.interceptors.response.use(
  response => response,
  async error => {
    if (error?.response?.status === 401) {
      await AsyncStorage.multiRemove([STORAGE_KEYS.TOKEN, STORAGE_KEYS.USER]);
      onUnauthorized();
    }
    return Promise.reject(error);
  },
);

// started by jamshed regitration and login fix
/** Extracts a genuine, readable message from an Axios / server / network error. */
export const getErrorMessage = error => {
  if (!error?.response) {
    if (error?.code === 'ECONNABORTED' || /timeout/i.test(error?.message || '')) {
      return 'Server connection timed out. Please check your internet or try again.';
    }
    return 'Cannot connect to server. Please check your internet or server status.';
  }

  const status = error.response.status;
  const data = error.response.data;
  const rawMsg = Array.isArray(data?.message)
    ? data.message.join('\n')
    : typeof data?.message === 'string'
      ? data.message.trim()
      : '';

  if (status >= 500) {
    if (rawMsg && rawMsg.toLowerCase() !== 'internal server error') {
      return `Server error (${status}): ${rawMsg}`;
    }
    return `Server error (${status}). Please try again later or contact support.`;
  }

  if (rawMsg) return rawMsg;
  if (typeof data === 'string' && data.trim() && !data.trim().startsWith('<')) {
    return data.trim();
  }
  return error?.message || `Request failed (${status})`;
};
// end by jamshed regitration and login fix

export default client;
