import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Engagement, Principal, TenantSettings } from '@redhawk/shared';
import { api, setToken, getToken } from './api/client.js';

// ---- auth ------------------------------------------------------------------
interface AuthCtx {
  principal: Principal | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}
const Auth = createContext<AuthCtx>(null!);
export const useAuth = () => useContext(Auth);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [principal, setPrincipal] = useState<Principal | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getToken()) { setLoading(false); return; }
    api.me().then(setPrincipal).catch(() => setToken(null)).finally(() => setLoading(false));
  }, []);

  const login = async (email: string, password: string) => {
    const res = await api.login(email, password);
    setToken(res.token);
    const me = await api.me();
    setPrincipal(me);
  };
  const logout = () => { api.logout().catch(() => {}); setToken(null); setPrincipal(null); };

  return <Auth.Provider value={{ principal, loading, login, logout }}>{children}</Auth.Provider>;
}

// ---- current engagement ----------------------------------------------------
interface AppCtx {
  engagements: Engagement[];
  current?: Engagement;
  setCurrentId: (id: string) => void;
  refreshEngagements: () => Promise<void>;
}
const App = createContext<AppCtx>(null!);
export const useApp = () => useContext(App);

export function AppProvider({ children }: { children: ReactNode }) {
  const { principal } = useAuth();
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [currentId, setCurrentId] = useState<string>(() => localStorage.getItem('rh_eng') ?? '');

  const refreshEngagements = async () => {
    const list = await api.engagements();
    setEngagements(list);
    setCurrentId((id) => id || list[0]?.id || '');
  };

  useEffect(() => { if (principal) refreshEngagements().catch(() => {}); }, [principal]);
  useEffect(() => { if (currentId) localStorage.setItem('rh_eng', currentId); }, [currentId]);

  const current = engagements.find((e) => e.id === currentId);
  return <App.Provider value={{ engagements, current, setCurrentId, refreshEngagements }}>{children}</App.Provider>;
}

// ---- branding (white-label) ------------------------------------------------
interface BrandCtx { settings: TenantSettings | null; reloadBranding: () => void; }
const Brand = createContext<BrandCtx>(null!);
export const useBranding = () => useContext(Brand);

export function BrandingProvider({ children }: { children: ReactNode }) {
  const { principal } = useAuth();
  const [settings, setSettings] = useState<TenantSettings | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!principal) return;
    api.settings().then((s) => {
      setSettings(s);
      // Apply the brand accent live. Semantic state colours are never rebranded.
      if (s.accent_hex) document.documentElement.style.setProperty('--accent', s.accent_hex);
      if (s.brand_name) document.title = `${s.brand_name} · Command Center`;
    }).catch(() => {});
  }, [principal, tick]);

  return <Brand.Provider value={{ settings, reloadBranding: () => setTick((t) => t + 1) }}>{children}</Brand.Provider>;
}
