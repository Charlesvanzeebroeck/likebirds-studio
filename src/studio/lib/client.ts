/** Browser helpers shared by the hub and the tools. */
export async function api<T = any>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `${res.status} ${res.statusText}`);
  return body as T;
}

export const getTokens = () => api('/api/tokens');
export const putTokens = (t: unknown) => api('/api/tokens', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(t) });

export async function setActiveDirection(id: string) {
  const t = await getTokens();
  t.meta.activeDirection = id;
  await putTokens(t);
}

export const listContent = (c: string) => api<{ id: string; data: any }[]>(`/api/content/${c}`);
export const putContent = (c: string, id: string, data: unknown) =>
  api(`/api/content/${c}/${encodeURIComponent(id)}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
export const deleteContent = (c: string, id: string) => api(`/api/content/${c}/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const getManifest = () => api('/api/assets');

export function toast(msg: string, kind: 'ok' | 'error' = 'ok') {
  const el = document.querySelector<HTMLElement>('.studio-toast');
  if (!el) return;
  el.textContent = msg;
  el.dataset.kind = kind;
  el.classList.add('is-on');
  clearTimeout((el as any)._t);
  (el as any)._t = setTimeout(() => el.classList.remove('is-on'), 2600);
}

/** Read a CSS custom property from the document (resolved token value). */
export const cssVar = (name: string, el: Element = document.documentElement) => getComputedStyle(el).getPropertyValue(name).trim();

/** Download a Blob with a filename. */
export function download(blob: Blob, filename: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
