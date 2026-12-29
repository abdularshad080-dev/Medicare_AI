import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../../api/client.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api('/auth/me')
      .then((data) => setUser(data.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  async function signIn(mode, form) {
    const data = await api(`/auth/${mode}`, { method: 'POST', body: form });
    setUser(data.user);
  }
  async function refresh() {
    const data = await api('/auth/me').catch(() => null);
    setUser(data?.user ?? null);
  }
  async function signOut() {
    await api('/auth/logout', { method: 'POST' });
    setUser(null);
  }

  return <AuthContext.Provider value={{ user, loading, signIn, signOut, refresh }}>{children}</AuthContext.Provider>;
}
