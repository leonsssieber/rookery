// API access. On the website the API lives on the same origin.
// In the iOS app (capacitor://localhost) it must point at the hosted server:
// set VITE_API_URL in client/.env.ios before "npm run build:ios" (the build refuses to run without it).
const isNativeApp = typeof window !== "undefined" && (location.protocol === "capacitor:" || location.protocol === "ionic:");
export const API_URL: string = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "";
export const APP_NAME = "Rookery";
/** Public website address, used for shareable links (challenge links from the app must open the website). */
export const WEB_URL: string = (import.meta.env.VITE_WEB_URL as string | undefined)?.replace(/\/$/, "") || (isNativeApp ? API_URL : location.origin);

const TOKEN_KEY = "rookery.token";
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, { method: opts.method || (opts.body ? "POST" : "GET"), headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  } catch {
    throw new ApiError("Can't reach the server. It may be waking up – try again in a few seconds.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  return data as T;
}

/** Wake the free-tier server (it sleeps after 15 min idle). Resolves true once it answers. */
export async function waitForServer(onWaiting?: () => void, maxMs = 90_000) {
  const start = Date.now();
  let notified = false;
  while (Date.now() - start < maxMs) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 4000);
      const r = await fetch(`${API_URL}/api/health`, { signal: ctrl.signal });
      clearTimeout(t);
      if (r.ok) return true;
    } catch { /* still waking */ }
    if (!notified) { notified = true; onWaiting?.(); }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return false;
}
