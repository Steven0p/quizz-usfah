import { createContext, useContext, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api, session } from './api';
import { t } from './i18n';

const Ctx = createContext(null);
const KNOWN = 'kwiz.hasAccount';
const OPEN = ['/enskripsyon', '/koneksyon', '/bliye-modpas', '/regleman'];

/** San kont, pa gen anyen: nouvo moun ale sou enskripsyon, ansyen sou koneksyon. */
export function RequireAccount({ children }) {
  const { user } = useAuth();
  const { pathname, search } = useLocation();
  if (user || OPEN.includes(pathname)) return children;
  const to = localStorage.getItem(KNOWN) ? '/koneksyon' : '/enskripsyon';
  return <Navigate to={to} state={{ from: pathname + search }} replace />;
}
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!session.token);

  const signOut = () => { session.clear(); setUser(null); };
  session.onExpired = signOut;
  const signIn = ({ token, user }) => {
    localStorage.setItem(KNOWN, '1');
    session.set(token);
    setUser(user);
  };

  useEffect(() => {
    if (session.token) api.get('/me').then(setUser, () => {}).finally(() => setReady(true));
  }, []);

  if (!ready) return <p className="muted py-16 text-center">{t.common.loading}</p>;
  return <Ctx.Provider value={{ user, setUser, signIn, signOut }}>{children}</Ctx.Provider>;
}

export function Private({ roles, children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/koneksyon" state={{ from: location.pathname + location.search }} replace />;
  if (roles) {
    if (!roles.includes(user.role)) return <Navigate to="/" replace />;
  }
  return children;
}
