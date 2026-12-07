import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, getToken, setToken } from './api.js';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!getToken());

  useEffect(() => {
    if (!getToken()) return;
    api.get('/auth/me').then((d) => setUser(d.user)).catch(() => setToken(null)).finally(() => setLoading(false));
  }, []);

  const logout = useCallback(async () => {
    try { await api.post('/auth/logout'); } catch { /* ignore */ }
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    const h = () => { setToken(null); setUser(null); };
    window.addEventListener('umbrella:logout', h);
    return () => window.removeEventListener('umbrella:logout', h);
  }, []);

  const login = async (login, password) => {
    const d = await api.post('/auth/login', { login, password });
    setToken(d.token);
    setUser(d.user);
    return d.user;
  };

  return <AuthCtx.Provider value={{ user, loading, login, logout }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
