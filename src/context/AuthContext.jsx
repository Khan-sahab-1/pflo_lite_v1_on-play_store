import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authApi } from '../api/auth';
import client, { setOnUnauthorized } from '../api/client';
import { STORAGE_KEYS } from '../config/config';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const [token, storedUser] = await AsyncStorage.multiGet([
          STORAGE_KEYS.TOKEN,
          STORAGE_KEYS.USER,
        ]);
        if (token[1] && storedUser[1]) {
          const parsed = JSON.parse(storedUser[1]);
          setUser(parsed);

          // Fetch fresh user profile in background to sync latest access rights
          try {
            const { data } = await client.get('/users/me');
            if (data) {
              const updated = {
                ...parsed,
                ...data,
                role: data.role?.name || data.role || parsed.role,
                company: data.company?.name || data.company || parsed.company,
                accessRights: data.accessRights || parsed.accessRights,
              };
              setUser(updated);
              await AsyncStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(updated));
            }
          } catch {
            // Keep parsed user if offline
          }
        }
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  const logout = useCallback(async () => {
    await AsyncStorage.multiRemove([STORAGE_KEYS.TOKEN, STORAGE_KEYS.USER]);
    setUser(null);
  }, []);

  useEffect(() => {
    // If any API call comes back 401, force the session back to Login.
    setOnUnauthorized(() => setUser(null));
  }, []);

  // started by jamshed ali - 2026-12-17 support two-step company selection for super-admin login
  const login = useCallback(async (email, password, companyId) => {
    setError(null);
    const res = await authApi.login(email, password, companyId);
    if (res?.requiresCompanySelection) {
      return res;
    }
    const { accessToken, user: loggedInUser } = res;
    await AsyncStorage.multiSet([
      [STORAGE_KEYS.TOKEN, accessToken],
      [STORAGE_KEYS.USER, JSON.stringify(loggedInUser)],
    ]);
    setUser(loggedInUser);
    return res;
  }, []);
  // end by jamshed ali - 2026-12-17

  const signup = useCallback(async (dto) => {
    setError(null);
    const { accessToken, user: loggedInUser } = await authApi.signup(dto);
    await AsyncStorage.multiSet([
      [STORAGE_KEYS.TOKEN, accessToken],
      [STORAGE_KEYS.USER, JSON.stringify(loggedInUser)],
    ]);
    setUser(loggedInUser);
    return loggedInUser;
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, isLoading, error, setError, login, signup, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
};
