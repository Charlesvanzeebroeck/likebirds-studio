/**
 * Client side of the asset live sync. Elements with `data-asset="<name>"` get their
 * src (or background-image for data-asset-bg) re-resolved when the hub changes the
 * manifest. Imported once by the site and studio layouts.
 */
import { resolveAsset, type Manifest } from './assets-core';

async function refresh() {
  const res = await fetch(`/assets/manifest.json?t=${Date.now()}`, { cache: 'no-store' });
  const m: Manifest = await res.json();
  let needsReload = false;
  document.querySelectorAll<HTMLElement>('[data-asset]').forEach((el) => {
    const a = resolveAsset(el.dataset.asset!, m);
    if (!a) return;
    const url = `/assets/${a.file}?v=${a.updatedAt}`;
    if (el instanceof HTMLImageElement) el.src = url;
    else if ('assetBg' in el.dataset) el.style.backgroundImage = `url("${url}")`;
    else needsReload = true; // placeholder box that now has a real asset
  });
  window.dispatchEvent(new CustomEvent('lb:assets-updated', { detail: m }));
  if (needsReload) location.reload();
}

if (import.meta.hot) {
  import.meta.hot.on('lb:assets-updated', refresh);
  import.meta.hot.on('lb:tokens-updated', () => window.dispatchEvent(new CustomEvent('lb:tokens-updated')));
}

export { refresh as refreshAssets };
