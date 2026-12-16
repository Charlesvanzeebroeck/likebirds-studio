/**
 * Moodboard workspace shared by /hub (overview) and /hub/library.
 * Big visual grid, click an asset for an instant poster preview (4:5, active direction),
 * drop or paste anywhere to add to the library, drop on a tile to replace it.
 */
import { api, getManifest, toast } from './client';
import { CATEGORIES, type Asset, type Manifest } from '../../lib/assets-core';
import { analyse, guessCategory, isFont, isSvgMarkup, mimeOf, slugify, ACCEPTED } from './hub-image';
import { h, isEditable } from './hub-ui';
import { initialTokens, fetchTokens, fontsReady, loadAsset, type Tok } from './render-kit';
import { renderPoster, type PosterText, type PosterMode } from './poster-render';

const root = document.querySelector<HTMLElement>('[data-hub-page]');
if (root) init(root);

const EXPECTED: Record<string, string[]> = {
  logos: ['logo-wordmark', 'logo-mark'],
  floorplans: ['floorplan-ground', 'floorplan-first'],
  portraits: ['portrait-experienced-member', 'portrait-newer-member'],
  covers: ['cover-book-pick-1', 'cover-book-pick-2', 'cover-book-pick-3'],
  layouts: ['layout-homepage-desktop', 'layout-homepage-mobile', 'layout-poster-story', 'layout-poster-a3'],
  engravings: [], space: [], textures: [], fonts: [],
};

const urlOf = (a: Asset) => `/assets/${a.file}?v=${a.updatedAt}`;
const pretty = (n: string) => n.replace(/^(bird|photo|texture|portrait|cover|logo|layout|font)-/, '').replace(/-/g, ' ');
const shortLicense = (s?: string) => !s ? '' : /public domain/i.test(s) ? 'Public domain' : /unsplash/i.test(s) ? 'Unsplash' : /ofl|open font/i.test(s) ? 'OFL' : s;
const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');

function init(root: HTMLElement) {
  const mode = root.dataset.hubPage ?? 'overview';
  const board = root.querySelector<HTMLElement>('[data-board]')!;
  const filterEl = root.querySelector<HTMLInputElement>('[data-hub-filter]');
  const countEl = root.querySelector<HTMLElement>('[data-hub-count]');
  const posterDataEl = document.getElementById('hub-poster-data');
  const posterText = JSON.parse(posterDataEl?.textContent ?? '{}').text as PosterText | undefined;

  let manifest: Manifest = { updatedAt: 0, assets: [] };
  let tok: Tok = initialTokens();
  let pendingSlot: { name: string; category: string } | null = null;
  let filter = '';

  // ------------------------------------------------------------------ modal
  document.body.insertAdjacentHTML('beforeend', `
    <div class="hub-modal" data-hub-modal hidden>
      <div class="hub-modal__backdrop" data-m-close></div>
      <aside class="hub-modal__panel" role="dialog" aria-modal="true" aria-label="Asset on a poster">
        <header class="hub-modal__head">
          <div class="hub-modal__title"><code data-m-name></code><span class="hub-badge" data-m-cat></span></div>
          <button type="button" class="secondary" data-m-close>Close</button>
        </header>
        <div class="hub-modal__body">
          <div class="hub-modal__stage">
            <canvas data-m-canvas width="1080" height="1350" aria-label="Poster preview"></canvas>
            <div class="hub-modal__font" data-m-font hidden>Aa</div>
            <p class="muted hub-modal__note">Preview on a 4:5 poster with the active direction.</p>
          </div>
          <div class="hub-modal__side">
            <p data-m-credit></p>
            <p class="muted" data-m-license></p>
            <p data-m-srcrow><a data-m-source target="_blank" rel="noopener"></a></p>
            <p><a class="btn" data-m-open href="/tools/poster">Open in Poster tool</a></p>
            <details class="hub-modal__edit">
              <summary>Edit details</summary>
              <form data-m-form>
                <div class="field"><label for="m-credit">Credit</label><input id="m-credit" name="credit" type="text" /></div>
                <div class="field"><label for="m-license">Licence</label><input id="m-license" name="license" type="text" /></div>
                <div class="field"><label for="m-source">Source</label><input id="m-source" name="source" type="text" /></div>
                <div class="field"><label for="m-tags">Tags</label><input id="m-tags" name="tags" type="text" /></div>
                <div class="row"><button type="submit">Save</button></div>
              </form>
            </details>
            <details>
              <summary>Replace file</summary>
              <input type="file" data-m-replace accept="${ACCEPTED.map((e) => '.' + e).join(',')}" />
            </details>
            <div class="row hub-modal__actions">
              <button type="button" class="secondary" data-m-active hidden>Set active</button>
              <button type="button" class="danger" data-m-delete>Delete</button>
            </div>
            <p class="err" data-m-err role="alert"></p>
          </div>
        </div>
      </aside>
    </div>`);
  document.body.insertAdjacentHTML('beforeend', `
    <div class="hub-drag" data-hub-drag hidden>Drop to add to the library</div>
    <div class="hub-tray" data-hub-tray hidden>
      <header class="hub-tray__head"><strong>Add to library</strong><button type="button" class="secondary" data-tray-close>Close</button></header>
      <div class="hub-tray__items" data-tray-items></div>
    </div>
    <input type="file" data-hub-file multiple hidden accept="${ACCEPTED.map((e) => '.' + e).join(',')}" />`);

  const modal = document.querySelector<HTMLElement>('[data-hub-modal]')!;
  const q = <T extends HTMLElement>(sel: string) => modal.querySelector<T>(sel)!;
  const canvas = q<HTMLCanvasElement>('[data-m-canvas]');
  const ctx = canvas.getContext('2d')!;
  const fontEl = q<HTMLElement>('[data-m-font]');
  const mForm = q<HTMLFormElement>('[data-m-form]');
  const mErr = q<HTMLElement>('[data-m-err]');
  const mDelete = q<HTMLButtonElement>('[data-m-delete]');
  const mActive = q<HTMLButtonElement>('[data-m-active]');
  const mReplace = q<HTMLInputElement>('[data-m-replace]');
  const mSourceRow = q<HTMLElement>('[data-m-srcrow]');
  const mSource = q<HTMLAnchorElement>('[data-m-source]');
  const mOpen = q<HTMLAnchorElement>('[data-m-open]');
  const tray = document.querySelector<HTMLElement>('[data-hub-tray]')!;
  const trayItems = tray.querySelector<HTMLElement>('[data-tray-items]')!;
  const dragOverlay = document.querySelector<HTMLElement>('[data-hub-drag]')!;
  const fileInput = document.querySelector<HTMLInputElement>('[data-hub-file]')!;
  let previewAsset: Asset | null = null;
  let deleting = false;

  const closeModal = () => {
    modal.hidden = true;
    document.body.classList.remove('hub-modal-open');
    previewAsset = null;
    deleting = false;
    mDelete.textContent = 'Delete';
  };
  modal.querySelectorAll('[data-m-close]').forEach((el) => el.addEventListener('click', closeModal));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) closeModal(); });

  function openPreview(a: Asset) {
    previewAsset = a;
    deleting = false;
    mDelete.textContent = 'Delete';
    mErr.textContent = '';
    q('[data-m-name]').textContent = a.name;
    q('[data-m-cat]').textContent = a.category;
    q('[data-m-credit]').textContent = a.credit ? `Credit: ${a.credit}` : 'Credit: [placeholder] add a credit';
    q('[data-m-license]').textContent = `Licence: ${a.license || '[placeholder] not recorded'}`;
    if (a.source) { mSourceRow.hidden = false; mSource.href = a.source; mSource.textContent = /^https?:/.test(a.source) ? a.source.replace(/^https?:\/\//, '').slice(0, 60) : a.source; }
    else mSourceRow.hidden = true;
    const params = new URLSearchParams();
    if (a.category === 'engravings') { params.set('bird', a.base); params.set('mode', 'intaglio'); }
    else if (a.category === 'space') { params.set('photo', a.base); params.set('mode', 'folio'); }
    else { params.set('mode', 'lamp'); }
    params.set('format', 'post');
    mOpen.href = `/tools/poster?${params.toString()}`;
    const family = manifest.assets.filter((x) => x.base === a.base);
    mActive.hidden = !(family.length > 1 && !a.active);
    (mForm.elements.namedItem('credit') as HTMLInputElement).value = a.credit ?? '';
    (mForm.elements.namedItem('license') as HTMLInputElement).value = a.license ?? '';
    (mForm.elements.namedItem('source') as HTMLInputElement).value = a.source ?? '';
    (mForm.elements.namedItem('tags') as HTMLInputElement).value = (a.tags ?? []).join(', ');
    modal.hidden = false;
    document.body.classList.add('hub-modal-open');
    void renderPreview();
    modal.querySelector<HTMLButtonElement>('[data-m-close]')!.focus();
  }

  async function renderPreview() {
    const a = previewAsset;
    if (!a) return;
    mErr.textContent = '';
    if (isFont(a.mime)) {
      canvas.hidden = true;
      fontEl.hidden = false;
      const fam = `hub-prev-${a.name.replace(/[^a-z0-9]/g, '-')}`;
      try {
        const ff = new FontFace(fam, `url("${urlOf(a)}")`);
        await ff.load();
        document.fonts.add(ff);
        fontEl.style.fontFamily = `"${fam}", serif`;
        fontEl.textContent = 'Aa Bb Cc 0123';
      } catch { fontEl.textContent = 'Font could not be loaded'; }
      return;
    }
    canvas.hidden = false;
    fontEl.hidden = true;
    try {
      const frame = { w: 1080, h: 1350, bleed: 0 };
      canvas.width = frame.w; canvas.height = frame.h;
      const img = await loadAsset(a.name, manifest);
      const pmode: PosterMode = a.category === 'engravings' ? 'intaglio' : 'folio';
      const bird = pmode === 'intaglio' ? img : null;
      const photo = pmode === 'folio' ? img : null;
      await fontsReady(tok);
      renderPoster(ctx, {
        tok, mode: pmode, format: 'post',
        text: posterText ?? {
          format: 'Show & tell', title: null, summary: '[placeholder] summary', when: '[placeholder] date · [placeholder] time',
          host: '[placeholder] host', location: 'Eskimofabriek, Ghent', guests: null, trial: '[placeholder] trial day',
        },
        bird, photo, logo: { name: 'logo-wordmark', el: null, url: null, isSvg: false }, loopMs: 6000, reduced: true,
      }, frame, 0);
    } catch (e) {
      mErr.textContent = `Preview failed: ${(e as Error).message}`;
    }
  }

  mForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const a = previewAsset; if (!a) return;
    const v = (n: string) => (mForm.elements.namedItem(n) as HTMLInputElement).value.trim();
    try {
      const updated = await api<Asset>('/api/assets', {
        method: 'PATCH', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: a.name, credit: v('credit'), license: v('license'), source: v('source'), tags: v('tags').split(',').map((t) => t.trim()).filter(Boolean) }),
      });
      toast(`Saved ${a.name}`);
      await refresh();
      openPreview(updated);
    } catch (e2) { mErr.textContent = (e2 as Error).message; }
  });

  mActive.addEventListener('click', async () => {
    const a = previewAsset; if (!a) return;
    try {
      const updated = await api<Asset>('/api/assets', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: a.name, active: true }) });
      toast(`${a.name} is now active`);
      await refresh();
      openPreview(updated);
    } catch (e) { mErr.textContent = (e as Error).message; }
  });

  mDelete.addEventListener('click', async () => {
    const a = previewAsset; if (!a) return;
    if (!deleting) { deleting = true; mDelete.textContent = 'Click again to delete'; return; }
    try {
      await api(`/api/assets?name=${encodeURIComponent(a.name)}`, { method: 'DELETE' });
      toast(`Deleted ${a.name}`);
      closeModal();
      await refresh();
    } catch (e) { mErr.textContent = (e as Error).message; deleting = false; mDelete.textContent = 'Delete'; }
  });

  mReplace.addEventListener('change', async () => {
    const a = previewAsset; const f = mReplace.files?.[0];
    mReplace.value = '';
    if (!a || !f) return;
    await replaceFile(a, f);
    const fresh = manifest.assets.find((x) => x.name === a.name);
    if (fresh) openPreview(fresh);
  });

  // --------------------------------------------------------------- tiles
  function fontSpecimen(a: Asset) {
    const fam = `hub-tile-${a.name.replace(/[^a-z0-9]/g, '-')}`;
    const sample = h('span', { class: 'hub-font-sample' }, 'Aa');
    new FontFace(fam, `url("${urlOf(a)}")`).load().then((ff) => {
      document.fonts.add(ff);
      sample.style.fontFamily = `"${fam}", serif`;
    }).catch(() => { sample.textContent = 'Aa'; });
    return sample;
  }

  function buildTile(a: Asset): HTMLElement {
    const media = h('div', { class: 'hub-tile__media hub-checker' });
    if (isFont(a.mime)) {
      const specimen = h('div', { class: 'hub-tile__font' }, fontSpecimen(a));
      media.append(specimen);
    } else {
      media.append(h('img', { src: urlOf(a), alt: a.credit ? `${a.name} — ${a.credit}` : a.name, loading: 'lazy', width: a.width, height: a.height }));
    }
    const lic = shortLicense(a.license);
    const tile = h('article', { class: 'hub-tile', 'data-tile': '', 'data-cat': a.category, 'data-name': a.name, tabindex: '0', role: 'button', 'aria-label': `${a.name}. Click to preview on a poster` },
      media,
      h('footer', { class: 'hub-tile__meta' },
        h('span', { class: 'hub-tile__name' }, pretty(a.name)),
        a.category === 'fonts' ? h('span', { class: 'hub-tile__sub' }, 'font') : (a.credit ? h('span', { class: 'hub-tile__sub' }, a.credit) : null),
        lic ? h('span', { class: 'hub-tile__lic' }, lic) : null));
    tile.addEventListener('click', () => openPreview(a));
    tile.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPreview(a); } });
    tile.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); tile.classList.add('is-over'); });
    tile.addEventListener('dragleave', () => tile.classList.remove('is-over'));
    tile.addEventListener('drop', async (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); e.stopPropagation();
      tile.classList.remove('is-over');
      const f = e.dataTransfer?.files[0];
      if (f) await replaceFile(a, f);
    });
    return tile;
  }

  function placeholderTile(name: string, category: string): HTMLElement {
    const t = h('article', { class: 'hub-tile hub-tile--ph', 'data-slot': name, 'data-cat': category, tabindex: '0', role: 'button', 'aria-label': `Add ${name}` },
      h('div', { class: 'hub-tile__media hub-tile__media--ph' }, h('span', { class: 'hub-ph-box' }, `[placeholder] ${name}`)),
      h('footer', { class: 'hub-tile__meta' }, h('span', { class: 'hub-tile__name' }, name), h('span', { class: 'hub-tile__sub' }, 'Add image')));
    const pick = () => pickForSlot(name, category);
    t.addEventListener('click', pick);
    t.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    t.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); t.classList.add('is-over'); });
    t.addEventListener('dragleave', () => t.classList.remove('is-over'));
    t.addEventListener('drop', async (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); e.stopPropagation(); t.classList.remove('is-over');
      const f = e.dataTransfer?.files[0];
      if (f) acceptFiles([f], { name, category });
    });
    return t;
  }

  function matches(a: { name: string; credit?: string; license?: string; tags?: string[] }) {
    if (!filter) return true;
    return [a.name, a.credit, a.license, ...(a.tags ?? [])].some((s) => s?.toLowerCase().includes(filter));
  }

  function renderBoard() {
    if (mode === 'overview') {
      const assets = [...manifest.assets].sort((a, b) => {
        const order = ['engravings', 'space', 'textures', 'fonts'];
        const ia = order.indexOf(a.category), ib = order.indexOf(b.category);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.name.localeCompare(b.name);
      }).filter(matches);
      const masonry = h('div', { class: 'hub-masonry' }, assets.map(buildTile));
      board.replaceChildren(assets.length ? masonry : h('p', { class: 'muted' }, 'Nothing matches the filter.'));
      return;
    }
    const sections = CATEGORIES.map((cat) => {
      const inCat = manifest.assets.filter((a) => a.category === cat);
      const shown = inCat.filter(matches).map(buildTile);
      const expected = (EXPECTED[cat] ?? []).filter((name) => !inCat.some((a) => a.base === name || a.name === name) && (!filter || name.includes(filter)));
      const ph = expected.map((n) => placeholderTile(n, cat));
      const tiles = [...shown, ...ph];
      if (!inCat.length && !tiles.length) tiles.push(placeholderTile(`${cat}-…`, cat));
      if (filter && !tiles.length) return null;
      return h('section', { class: 'hub-lib-cat', id: `cat-${cat}`, 'aria-labelledby': `cat-${cat}-h` },
        h('header', { class: 'hub-lib-cat__head' },
          h('h2', { class: 'hub-title', id: `cat-${cat}-h` }, cat),
          h('span', { class: 'muted' }, `${inCat.length}${ph.length ? ` · ${ph.length} to add` : ''}`)),
        h('div', { class: 'hub-masonry' }, tiles));
    }).filter(Boolean) as HTMLElement[];
    if (!sections.length) sections.push(h('p', { class: 'muted' }, 'Nothing matches the filter.'));
    board.replaceChildren(h('nav', { class: 'hub-cat-jump', 'aria-label': 'Categories' },
      CATEGORIES.filter((c) => manifest.assets.some((a) => a.category === c) || (EXPECTED[c]?.length ?? 0) > 0)
        .map((c) => h('a', { href: `#cat-${c}` }, c))), ...sections);
  }

  async function refresh(m?: Manifest) {
    try {
      manifest = m && Array.isArray(m.assets) ? m : await getManifest();
    } catch (e) {
      board.replaceChildren(h('p', { class: 'err' }, `Could not load the library: ${(e as Error).message}`));
      return;
    }
    if (countEl) countEl.textContent = `${manifest.assets.length} asset${manifest.assets.length === 1 ? '' : 's'}`;
    renderBoard();
    if (previewAsset) {
      const fresh = manifest.assets.find((x) => x.name === previewAsset!.name);
      if (fresh) previewAsset = fresh;
    }
  }

  // --------------------------------------------------------------- replace / add
  async function replaceFile(a: Asset, file: File) {
    const mime = mimeOf(file);
    if (!mime) { toast(`Not an accepted file: ${file.name}`, 'error'); return; }
    try {
      const an = await analyse(file, mime);
      const fd = new FormData();
      fd.append('file', new File([file], file.name, { type: mime }));
      fd.append('name', a.name); fd.append('category', a.category);
      if (an.width) fd.append('width', String(an.width));
      if (an.height) fd.append('height', String(an.height));
      fd.append('warnings', JSON.stringify(an.warnings));
      await api('/api/assets', { method: 'POST', body: fd });
      toast(`Replaced ${a.name}`);
      await refresh();
      if (!modal.hidden) void renderPreview();
    } catch (e) { toast(`Not replaced: ${(e as Error).message}`, 'error'); }
  }

  function pickForSlot(name: string, category: string) {
    pendingSlot = { name, category };
    fileInput.click();
  }

  function acceptFiles(files: Iterable<File>, slot?: { name: string; category: string }) {
    const rejected: string[] = [];
    for (const f of files) {
      const mime = mimeOf(f);
      if (!mime) { rejected.push(f.name || f.type || 'item'); continue; }
      const blob = f.type === mime ? f : new Blob([f], { type: mime });
      addQuick(blob, mime, slot?.name ?? f.name.replace(/\.[a-z0-9]+$/i, ''), slot?.category ?? guessCategory(f.name, mime) ?? '');
    }
    if (rejected.length) toast(`Not accepted (${ACCEPTED.join(', ')}): ${rejected.join(', ')}`, 'error');
  }

  async function addQuick(blob: Blob, mime: string, rawName: string, category: string) {
    let analysis;
    try { analysis = await analyse(blob, mime); }
    catch (e) { toast(`Could not read the file: ${(e as Error).message}`, 'error'); return; }
    const previewUrl = URL.createObjectURL(blob);
    const name = slugify(rawName) || `asset-${Date.now()}`;
    const nameIn = h('input', { type: 'text', value: name, 'aria-label': 'Asset name', spellcheck: 'false' });
    const catSel = h('select', { 'aria-label': 'Category' },
      h('option', { value: '' }, 'Category…'),
      CATEGORIES.map((c) => h('option', { value: c, selected: c === category }, c)));
    const creditIn = h('input', { type: 'text', placeholder: 'Credit', 'aria-label': 'Credit' });
    const licenseIn = h('input', { type: 'text', placeholder: 'Licence', 'aria-label': 'Licence' });
    const err = h('p', { class: 'err', role: 'alert' });
    const save = h('button', { type: 'button' }, 'Add');
    const discard = h('button', { type: 'button', class: 'secondary', 'aria-label': 'Discard' }, '×');
    const visual = isFont(mime) ? h('div', { class: 'hub-quick__preview hub-quick__preview--font' }, 'Aa') : h('div', { class: 'hub-quick__preview' }, h('img', { src: previewUrl, alt: 'Incoming image' }));
    const card = h('article', { class: 'hub-quick' }, visual,
      h('div', { class: 'hub-quick__fields' }, nameIn, catSel, h('div', { class: 'hub-quick__two' }, creditIn, licenseIn), h('div', { class: 'row' }, save, discard), err));
    const remove = () => {
      URL.revokeObjectURL(previewUrl);
      card.remove();
      if (!trayItems.children.length) tray.hidden = true;
    };
    discard.addEventListener('click', remove);
    save.addEventListener('click', async () => {
      err.textContent = '';
      const n = slugify(nameIn.value);
      const cat = catSel.value;
      if (!n) { err.textContent = 'Name is required'; nameIn.focus(); return; }
      if (!cat) { err.textContent = 'Choose a category'; catSel.focus(); return; }
      save.disabled = true;
      try {
        const ext = mime === 'image/svg+xml' ? 'svg' : (mime.split('/')[1] || 'bin').replace('jpeg', 'jpg').replace('svg+xml', 'svg');
        const fd = new FormData();
        fd.append('file', new File([blob], `${n}.${ext}`, { type: mime }));
        fd.append('name', n); fd.append('category', cat);
        fd.append('credit', creditIn.value); fd.append('license', licenseIn.value);
        if (analysis.width) fd.append('width', String(analysis.width));
        if (analysis.height) fd.append('height', String(analysis.height));
        fd.append('warnings', JSON.stringify(analysis.warnings));
        await api('/api/assets', { method: 'POST', body: fd });
        toast(`Added ${n}`);
        remove();
        await refresh();
      } catch (e) { err.textContent = `Not saved: ${(e as Error).message}`; save.disabled = false; }
    });
    trayItems.prepend(card);
    tray.hidden = false;
    catSel.focus();
  }

  // --------------------------------------------------------------- events
  root.querySelectorAll<HTMLElement>('[data-hub-add]').forEach((btn) => btn.addEventListener('click', () => { pendingSlot = null; fileInput.click(); }));
  fileInput.addEventListener('change', () => {
    const slot = pendingSlot; pendingSlot = null;
    if (fileInput.files) acceptFiles([...fileInput.files], slot ?? undefined);
    fileInput.value = '';
  });
  tray.querySelector('[data-tray-close]')?.addEventListener('click', () => { tray.hidden = true; });
  filterEl?.addEventListener('input', () => { filter = filterEl.value.trim().toLowerCase(); renderBoard(); });

  window.addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); dragOverlay.hidden = false; } });
  window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) dragOverlay.hidden = true; });
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragOverlay.hidden = true;
    if (e.dataTransfer?.files.length) acceptFiles(e.dataTransfer.files);
  });
  document.addEventListener('paste', (e) => {
    if (isEditable(e.target)) return;
    const cd = e.clipboardData; if (!cd) return;
    const files = [...cd.items].filter((i) => i.kind === 'file' && i.type.startsWith('image/')).map((i) => i.getAsFile()).filter(Boolean) as File[];
    if (files.length) {
      e.preventDefault();
      for (const f of files) addQuick(f, f.type || 'image/png', `paste-${Date.now()}`, guessCategory('', f.type) ?? '');
      return;
    }
    const text = cd.getData('text/plain') || cd.getData('text/html');
    if (text && isSvgMarkup(text)) {
      e.preventDefault();
      const svg = text.slice(text.search(/<svg[\s>]/i), text.toLowerCase().lastIndexOf('</svg>') + 6);
      addQuick(new Blob([svg], { type: 'image/svg+xml' }), 'image/svg+xml', `paste-${Date.now()}`, '');
    }
  });

  window.addEventListener('lb:assets-updated', (e) => {
    const detail = (e as CustomEvent).detail;
    void refresh(detail && Array.isArray(detail.assets) ? detail : undefined);
  });
  window.addEventListener('lb:tokens-updated', async () => {
    try { tok = await fetchTokens(); } catch { /* keep current */ }
    if (!modal.hidden) void renderPreview();
  });

  void refresh();
}
