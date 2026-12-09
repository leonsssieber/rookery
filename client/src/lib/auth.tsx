import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, getToken, setToken } from "./api";
import { resetSocket } from "./socket";

export interface User { id: number; username: string; guest: boolean }

interface AuthCtx {
  user: User | null;
  ready: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string) => Promise<void>;
  logout: () => void;
  ensureIdentity: () => Promise<User>;
}

const Ctx = createContext<AuthCtx>(null!);
const USER_KEY = "rookery.user";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    try { return getToken() ? JSON.parse(localStorage.getItem(USER_KEY) || "null") : null; } catch { return null; }
  });
  const [ready, setReady] = useState(false);

  const store = (token: string | null, u: User | null) => {
    setToken(token);
    if (u) localStorage.setItem(USER_KEY, JSON.stringify(u)); else localStorage.removeItem(USER_KEY);
    setUser(u);
    resetSocket();
  };

  useEffect(() => {
    // Validate a stored registered session
    if (user && !user.guest) {
      api("/me").then(() => setReady(true)).catch((e) => { if (e.status === 401) store(null, null); setReady(true); });
    } else setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = async (username: string, password: string) => {
    const r = await api("/auth/login", { body: { username, password } });
    store(r.token, r.user);
  };
  const register = async (username: string, password: string) => {
    const r = await api("/auth/register", { body: { username, password } });
    store(r.token, r.user);
  };
  const logout = () => store(null, null);
  /** Returns the current user, creating a guest session when nobody is logged in. */
  const ensureIdentity = useCallback(async () => {
    if (user && getToken()) return user;
    const r = await api("/auth/guest", { method: "POST" });
    store(r.token, r.user);
    return r.user as User;
  }, [user]);

  return <Ctx.Provider value={{ user, ready, login, register, logout, ensureIdentity }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
