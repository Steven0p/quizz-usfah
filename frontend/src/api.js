import { t } from './i18n';

const KEY = 'kwiz.token';
export const session = {
  get token() { return localStorage.getItem(KEY); },
  set(token) { localStorage.setItem(KEY, token); },
  clear() { localStorage.removeItem(KEY); },
  onExpired: () => {},
};

async function request(path, { method = 'GET', body, csv } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(session.token && { Authorization: `Bearer ${session.token}` }),
        ...(csv !== undefined ? { 'Content-Type': 'text/csv' } : body && { 'Content-Type': 'application/json' }),
      },
      body: csv ?? (body && JSON.stringify(body)),
    });
  } catch {
    throw Object.assign(new Error(t.common.network), { code: 'NETWORK' });
  }
  if (res.ok) {
    if (res.status === 204) return null;
    return res.headers.get('content-type')?.includes('json') ? res.json() : res.blob();
  }
  const data = await res.json().catch(() => null);
  if (data?.error?.code === 'UNAUTHENTICATED') session.onExpired();
  throw Object.assign(new Error(data?.error?.message ?? t.common.network), {
    code: data?.error?.code, details: data?.errors,
  });
}

export const api = {
  get: (p) => request(p),
  post: (p, body) => request(p, { method: 'POST', body }),
  patch: (p, body) => request(p, { method: 'PATCH', body }),
  del: (p, body) => request(p, { method: 'DELETE', body }),
  csv: (p, csv) => request(p, { method: 'POST', csv }),
};

export async function download(path, filename) {
  const url = URL.createObjectURL(await api.get(path));
  Object.assign(document.createElement('a'), { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
