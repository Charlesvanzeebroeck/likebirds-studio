/**
 * Brand Hub asset library + intake (plan section 2).
 * Intake: dropped files (multi), clipboard bitmaps, pasted SVG markup. Each item gets an
 * intake card; saving POSTs multipart to /api/assets. The library lists the manifest by
 * category, groups variants (name.v2) under their base name, and supports set active,
 * replace (drop onto a card), edit and delete with an inline confirm.
 */
import { api, getManifest, toast } from './client';
import { CATEGORIES, baseName, type Asset, type Manifest } from '../../lib/assets-core';
import { analyse, removeWhite, slugify, today, mimeOf, isFont, isSvgMarkup, guessCategory, ACCEPTED, type Analysis } from './hub-image';
import { h, inlineConfirm, isEditable, fmtDims, nextId } from './hub-ui';

const root = document.querySelector<HTMLElement>('[data-hub-library]')!;
const dropZone = root.querySelector<HTMLElement>('.hub-drop')!;
const fileInput = root.querySelector<HTMLInputElement>('#hub-file-input')!;
const queueEl = root.querySelector<HTMLElement>('.hub-queue')!;
const libEl = root.querySelector<HTMLElement>('.hub-lib')!;
const filterEl = root.querySelector<HTMLInputElement>('#hub-lib-filter')!;
const DEFAULT_THRESHOLD = Number(root.dataset.inkThreshold ?? '0.55');

let manifest: Manifest = { updatedAt: 0, assets: [] };

/** Same format as assetUrl() in src/lib/assets.ts, but for one exact variant (assetUrl resolves the active one). */
const fileUrl = (a: Asset) => `/assets/${a.file}?v=${a.updatedAt}`;

// ---------------------------------------------------------------------------
// Intake
// ---------------------------------------------------------------------------
type Item = {
  id: string;
  original: Blob;
  blob: Blob;
  mime: string;
  fromPaste: boolean;
  fileName?: string;
  analysis: Analysis;
  nameTouched: boolean;
  inked: boolean;
  card: HTMLElement;
  refresh: () => void;
};
const queue: Item[] = [];

function autoName(category: string, item: Pick<Item, 'fromPaste' | 'fileName' | 'id'>) {
  if (!item.fromPaste && item.fileName) return slugify(item.fileName.replace(/\.[a-z0-9]+$/i, ''));
  const base = `${category || 'asset'}-${today()}`;
  const taken = (n: string) => manifest.assets.some((a) => a.name === n) || queue.some((q) => q.id !== item.id && nameOf(q) === n);
  if (!taken(base)) return base;
  for (let i = 2; ; i++) if (!taken(`${base}-${i}`)) return `${base}-${i}`;
}
const nameOf = (q: Item) => slugify(q.card.querySelector<HTMLInputElement>('[name=name]')?.value ?? '');

async function addItem(blob: Blob, mime: string, fromPaste: boolean, fileName?: string) {
  let analysis: Analysis;
  try { analysis = await analyse(blob, mime); }
  catch (e) { toast(`Could not read ${fileName ?? 'pasted image'}: ${(e as Error).message}`, 'error'); return; }
  const item = { id: nextId('intake'), original: blob, blob, mime, fromPaste, fileName, analysis, nameTouched: false, inked: false } as Item;
  buildCard(item);
  queue.push(item);
  queueEl.prepend(item.card);
  updateQueueState();
  item.card.querySelector<HTMLElement>('select')?.focus();
}

function updateQueueState() {
  root.querySelector<HTMLElement>('.hub-queue-empty')!.hidden = queue.length > 0;
  queue.forEach((q) => q.refresh());
}

function buildCard(item: Item) {
  const id = item.id;
  const raster = !isFont(item.mime) && item.mime !== 'image/svg+xml';
  const guessed = guessCategory(item.fileName ?? '', item.mime) ?? '';
  const preview = h('div', { class: 'hub-intake__preview hub-checker' });
  const setPreview = () => {
    preview.replaceChildren();
    if (isFont(item.mime)) { preview.append(h('span', { class: 'muted' }, `Font file (${item.mime})`)); return; }
    const img = h('img', { alt: 'Preview of the incoming image', src: URL.createObjectURL(item.blob) });
    img.onload = () => setTimeout(() => URL.revokeObjectURL(img.src), 1000);
    preview.append(img);
  };
  setPreview();

  const category = h('select', { name: 'category', id: `${id}-cat`, required: true },
    h('option', { value: '' }, 'Choose category…'),
    CATEGORIES.map((c) => h('option', { value: c, selected: c === guessed }, c)));
  const name = h('input', { name: 'name', id: `${id}-name`, type: 'text', autocomplete: 'off', spellcheck: 'false', value: autoName(guessed, item) });
  const source = h('input', { name: 'source', id: `${id}-src`, type: 'text', placeholder: 'e.g. Drive/LikeBirds/logo.ai or archive URL' });
  const tags = h('input', { name: 'tags', id: `${id}-tags`, type: 'text', placeholder: 'comma separated' });
  const credit = h('input', { name: 'credit', id: `${id}-credit`, type: 'text' });
  const creditLabel = h('label', { for: `${id}-credit` }, 'Credit');
  const standIn = h('input', { name: 'standIn', id: `${id}-standin`, type: 'checkbox' });
  const nameNote = h('p', { class: 'hub-note', 'aria-live': 'polite' });
  const warnList = h('ul', { class: 'hub-warnings', 'aria-live': 'polite' });
  const dims = h('p', { class: 'muted hub-dims' });
  const err = h('p', { class: 'err', role: 'alert' });

  const thr = h('input', { type: 'range', min: '0.05', max: '0.99', step: '0.01', value: String(DEFAULT_THRESHOLD), id: `${id}-thr` });
  const thrOut = h('output', { for: `${id}-thr` }, DEFAULT_THRESHOLD.toFixed(2));
  const inkBtn = h('button', { type: 'button', class: 'secondary' }, 'Remove white background');
  const revertBtn = h('button', { type: 'button', class: 'secondary', hidden: true }, 'Revert to original');
  thr.addEventListener('input', () => { thrOut.textContent = Number(thr.value).toFixed(2); });
  inkBtn.addEventListener('click', async () => {
    inkBtn.disabled = true; err.textContent = '';
    try {
      item.blob = await removeWhite(item.original, Number(thr.value));
      item.mime = 'image/png';
      item.inked = true;
      item.analysis = await analyse(item.blob, item.mime);
      setPreview(); revertBtn.hidden = false; refresh();
    } catch (e) { err.textContent = `Remove white background failed: ${(e as Error).message}`; }
    inkBtn.disabled = false;
  });
  revertBtn.addEventListener('click', async () => {
    item.blob = item.original; item.mime = item.original.type || item.mime; item.inked = false;
    item.analysis = await analyse(item.blob, item.mime);
    setPreview(); revertBtn.hidden = true; refresh();
  });

  const save = h('button', { type: 'button' }, 'Save to library');
  const discard = h('button', { type: 'button', class: 'secondary' }, 'Discard');

  name.addEventListener('input', () => { item.nameTouched = true; updateQueueState(); });
  category.addEventListener('change', () => {
    if (!item.nameTouched && item.fromPaste) name.value = autoName(category.value, item);
    updateQueueState();
  });
  credit.addEventListener('input', refresh);
  discard.addEventListener('click', () => { removeItem(item); });
  save.addEventListener('click', () => saveItem(item));

  function refresh() {
    const n = slugify(name.value);
    const cat = category.value;
    const existing = manifest.assets.find((a) => a.name === n);
    const dup = queue.some((q) => q !== item && nameOf(q) === n);
    nameNote.replaceChildren();
    if (n && n !== name.value.trim()) nameNote.append(h('span', { class: 'muted' }, `Saved as `), h('code', {}, n), ' ');
    if (existing) nameNote.append(h('span', { class: 'warn' }, `Replaces ${existing.name} (${existing.category}${existing.category !== cat && cat ? `, moves to ${cat}` : ''})`));
    if (/\.v\d+$/.test(n)) nameNote.append(' ', h('span', { class: 'muted' }, `Variant of ${baseName(n)}`));
    if (dup) nameNote.append(' ', h('span', { class: 'warn' }, 'Same name as another card in the queue'));
    const needsCredit = cat === 'engravings';
    creditLabel.textContent = needsCredit ? 'Credit (required for engravings)' : 'Credit';
    credit.required = needsCredit;
    const a = item.analysis;
    dims.textContent = isFont(item.mime) ? 'Font file' : `${fmtDims(a.width, a.height)} px${item.mime === 'image/svg+xml' ? ' (SVG)' : ''}${item.inked ? ' · white removed' : ''}`;
    warnList.replaceChildren(...a.warnings.map((w) => h('li', { class: 'warn' }, w)));
    inkRow.hidden = !raster;
    let block = '';
    if (!cat) block = 'Choose a category';
    else if (!n) block = 'Name is required';
    else if (needsCredit && !credit.value.trim()) block = 'Credit is required for engravings';
    else if (dup) block = 'Two cards have the same name';
    save.disabled = !!block;
    save.title = block;
    blockNote.textContent = block;
  }
  const blockNote = h('span', { class: 'muted' });
  const inkRow = h('div', { class: 'hub-ink' },
    h('label', { for: `${id}-thr` }, 'Ink threshold (luma; lighter becomes transparent)'),
    h('div', { class: 'row' }, thr, thrOut),
    h('div', { class: 'row' }, inkBtn, revertBtn));

  item.card = h('article', { class: 'hub-intake studio-panel', 'aria-label': `Incoming ${item.fileName ?? 'paste'}` },
    preview,
    h('div', { class: 'hub-intake__form' },
      h('p', { class: 'muted hub-intake__origin' }, item.fromPaste ? `Pasted ${item.mime === 'image/svg+xml' ? 'SVG markup' : 'bitmap'}` : `File: ${item.fileName}`),
      h('div', { class: 'hub-form-grid' },
        h('div', { class: 'field' }, h('label', { for: `${id}-cat` }, 'Category'), category),
        h('div', { class: 'field' }, h('label', { for: `${id}-name` }, 'Name'), name)),
      nameNote,
      h('div', { class: 'hub-form-grid' },
        h('div', { class: 'field' }, creditLabel, credit),
        h('div', { class: 'field' }, h('label', { for: `${id}-tags` }, 'Tags'), tags)),
      h('div', { class: 'field' }, h('label', { for: `${id}-src` }, 'Source file path (optional)'), source),
      h('label', { class: 'row hub-check', for: `${id}-standin` }, standIn, 'Stand-in (moodboard image, flagged on the site)'),
      dims, warnList, inkRow,
      h('div', { class: 'row' }, save, discard, blockNote),
      err));
  item.refresh = refresh;
  refresh();
}

function removeItem(item: Item) {
  const i = queue.indexOf(item);
  if (i >= 0) queue.splice(i, 1);
  item.card.remove();
  updateQueueState();
  (queue[0]?.card.querySelector('select') ?? dropZone).focus();
}

async function saveItem(item: Item) {
  const c = item.card;
  const v = (n: string) => c.querySelector<HTMLInputElement>(`[name=${n}]`)!;
  const err = c.querySelector<HTMLElement>('.err')!;
  const btn = [...c.querySelectorAll('button')].find((b) => b.textContent === 'Save to library')!;
  err.textContent = '';
  btn.disabled = true;
  const name = slugify(v('name').value);
  const fd = new FormData();
  const ext = item.mime === 'image/svg+xml' ? 'svg' : item.mime.split('/')[1].replace('jpeg', 'jpg');
  fd.append('file', new File([item.blob], `${name}.${ext}`, { type: item.mime }));
  fd.append('name', name);
  fd.append('category', v('category').value);
  fd.append('credit', v('credit').value);
  fd.append('source', v('source').value);
  fd.append('tags', v('tags').value);
  fd.append('standIn', String(v('standIn').checked));
  if (item.analysis.width) fd.append('width', String(item.analysis.width));
  if (item.analysis.height) fd.append('height', String(item.analysis.height));
  fd.append('warnings', JSON.stringify(item.analysis.warnings));
  try {
    const existed = manifest.assets.some((a) => a.name === name);
    const asset = await api<Asset>('/api/assets', { method: 'POST', body: fd });
    toast(`${existed ? 'Replaced' : 'Saved'} ${asset.name}`);
    removeItem(item);
    await refreshLibrary();
  } catch (e) {
    err.textContent = `Not saved: ${(e as Error).message}`;
    btn.disabled = false;
  }
}

function acceptFiles(files: Iterable<File>, fromPaste = false) {
  let rejected: string[] = [];
  for (const f of files) {
    const mime = mimeOf(f);
    if (!mime) { rejected.push(f.name || f.type || 'item'); continue; }
    const blob = f.type === mime ? f : new Blob([f], { type: mime });
    addItem(blob, mime, fromPaste, fromPaste ? undefined : f.name);
  }
  if (rejected.length) toast(`Not an accepted file (${ACCEPTED.join(', ')}): ${rejected.join(', ')}`, 'error');
}

const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');

// The page itself never opens a dropped file.
window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
window.addEventListener('drop', (e) => { if (hasFiles(e)) e.preventDefault(); });

dropZone.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer!.dropEffect = 'copy'; dropZone.classList.add('is-over'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('is-over'));
dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('is-over');
  if (e.dataTransfer?.files.length) { acceptFiles(e.dataTransfer.files); return; }
  const text = e.dataTransfer?.getData('text/plain');
  if (text && isSvgMarkup(text)) addItem(new Blob([text], { type: 'image/svg+xml' }), 'image/svg+xml', true);
});
dropZone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });
root.querySelector('#hub-choose')!.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => { if (fileInput.files) acceptFiles([...fileInput.files]); fileInput.value = ''; });

document.addEventListener('paste', (e) => {
  if (isEditable(e.target)) return; // normal text paste into a field
  const cd = e.clipboardData;
  if (!cd) return;
  const files = [...cd.items].filter((i) => i.kind === 'file' && i.type.startsWith('image/')).map((i) => i.getAsFile()).filter(Boolean) as File[];
  if (files.length) { e.preventDefault(); acceptFiles(files, true); return; }
  const text = cd.getData('text/plain') || cd.getData('text/html');
  if (text && isSvgMarkup(text)) {
    e.preventDefault();
    const svg = text.slice(text.search(/<svg[\s>]/i), text.toLowerCase().lastIndexOf('</svg>') + 6);
    addItem(new Blob([svg], { type: 'image/svg+xml' }), 'image/svg+xml', true);
    return;
  }
  if (cd.types.length) toast('Clipboard has no image or SVG markup', 'error');
});

// ---------------------------------------------------------------------------
// Library
// ---------------------------------------------------------------------------
async function refreshLibrary(m?: Manifest) {
  try { manifest = m ?? (await getManifest()); }
  catch (e) { libEl.replaceChildren(h('p', { class: 'err' }, `Could not load the manifest: ${(e as Error).message}`)); return; }
  renderLibrary();
  queue.forEach((q) => q.refresh());
}

function renderLibrary() {
  // Keep open edit forms (and what was typed in them) across re-renders.
  const open = new Map<string, Record<string, string | boolean>>();
  libEl.querySelectorAll<HTMLFormElement>('form.hub-edit').forEach((f) => {
    const vals: Record<string, string | boolean> = {};
    f.querySelectorAll<HTMLInputElement>('input').forEach((i) => (vals[i.name] = i.type === 'checkbox' ? i.checked : i.value));
    open.set(f.dataset.name!, vals);
  });
  const q = filterEl.value.trim().toLowerCase();
  const match = (a: Asset) => !q || [a.name, a.credit, a.source, ...(a.tags ?? [])].some((s) => s?.toLowerCase().includes(q));
  const total = manifest.assets.length;
  root.querySelector<HTMLElement>('.hub-lib-count')!.textContent = `${total} asset${total === 1 ? '' : 's'}`;
  libEl.replaceChildren(...CATEGORIES.map((cat) => {
    const inCat = manifest.assets.filter((a) => a.category === cat);
    const shown = inCat.filter(match);
    const families = new Map<string, Asset[]>();
    for (const a of shown) families.set(a.base, [...(families.get(a.base) ?? []), a]);
    return h('section', { class: 'hub-lib-cat', id: `cat-${cat}`, 'aria-labelledby': `cat-${cat}-h` },
      h('h2', { class: 'hub-title', id: `cat-${cat}-h` }, cat, ' ', h('span', { class: 'muted' }, `(${inCat.length})`)),
      families.size === 0
        ? h('p', { class: 'muted' }, inCat.length ? 'No match for the filter.' : 'None yet.')
        : h('div', { class: 'hub-families' }, [...families.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([base, list]) => {
            list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
            return h('div', { class: 'hub-family', 'aria-label': `${base} and its variants` },
              list.length > 1 ? h('p', { class: 'hub-family__head' }, h('code', {}, base), ` ${list.length} variants`) : null,
              h('div', { class: 'hub-family__list' }, list.map((a) => assetCard(a, list.length, open.get(a.name)))));
          })));
  }));
}

function assetCard(a: Asset, familySize: number, openEdit?: Record<string, string | boolean>): HTMLElement {
  const thumb = h('div', { class: 'hub-asset__thumb hub-checker' });
  if (isFont(a.mime)) {
    const fam = `hub-font-${a.name.replace(/[^a-z0-9]/g, '-')}`;
    const sample = h('span', { class: 'hub-font-sample' }, 'Aa Bb Cc 0123');
    thumb.append(sample);
    new FontFace(fam, `url("${fileUrl(a)}")`).load().then((ff) => { document.fonts.add(ff); sample.style.fontFamily = `"${fam}"`; }).catch(() => { sample.textContent = 'Font could not be loaded'; });
  } else {
    thumb.append(h('img', { src: fileUrl(a), alt: a.name, loading: 'lazy', width: a.width, height: a.height }));
  }
  const actions = h('div', { class: 'row hub-asset__actions' });
  const err = h('p', { class: 'err', role: 'alert' });
  const card = h('article', { class: 'hub-asset studio-panel', 'data-name': a.name, 'aria-label': a.name },
    thumb,
    h('div', { class: 'hub-asset__meta' },
      h('p', { class: 'row' }, h('code', {}, a.name),
        familySize > 1 && a.active ? h('span', { class: 'hub-badge hub-badge--on' }, 'active') : null,
        a.standIn ? h('span', { class: 'hub-badge' }, 'stand-in') : null),
      h('p', { class: 'muted' }, `${fmtDims(a.width, a.height)} · ${a.file.split('.').pop()}`),
      a.credit ? h('p', {}, h('span', { class: 'muted' }, 'Credit: '), a.credit) : a.category === 'engravings' ? h('p', { class: 'warn' }, 'Credit missing') : null,
      a.source ? h('p', { class: 'hub-asset__src' }, h('span', { class: 'muted' }, 'Source: '), a.source) : null,
      a.tags?.length ? h('p', { class: 'hub-tags' }, a.tags.map((t) => h('span', { class: 'hub-tag' }, t))) : null,
      a.warnings?.length ? h('ul', { class: 'hub-warnings' }, a.warnings.map((w) => h('li', { class: 'warn' }, w))) : null,
      actions, err),
    h('div', { class: 'hub-asset__dropmsg', 'aria-hidden': 'true' }, `Drop to replace ${a.name}`));

  if (familySize > 1 && !a.active) {
    actions.append(h('button', { type: 'button', class: 'secondary', onclick: async () => {
      try { await api('/api/assets', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: a.name, active: true }) }); toast(`${a.name} is now active for ${a.base}`); refreshLibrary(); }
      catch (e) { err.textContent = (e as Error).message; }
    } }, 'Set active'));
  }
  const editBtn = h('button', { type: 'button', class: 'secondary', 'aria-expanded': 'false' }, 'Edit details');
  const delHost = h('span', {}, h('button', { type: 'button', class: 'danger', onclick: () =>
    inlineConfirm(delHost, `Delete ${a.name}?`, 'Delete', async () => {
      await api(`/api/assets?name=${encodeURIComponent(a.name)}`, { method: 'DELETE' });
      toast(`Deleted ${a.name}`);
      refreshLibrary();
    }) }, 'Delete'));
  actions.append(editBtn, delHost);

  const openForm = (vals?: Record<string, string | boolean>) => {
    const fid = nextId('edit');
    const v = (k: keyof Asset, fallback: string) => (vals && k in vals ? vals[k as string] : fallback);
    const form = h('form', { class: 'hub-edit', 'data-name': a.name },
      h('div', { class: 'field' }, h('label', { for: `${fid}-c` }, a.category === 'engravings' ? 'Credit (required)' : 'Credit'),
        h('input', { id: `${fid}-c`, name: 'credit', type: 'text', value: String(v('credit', a.credit ?? '')), required: a.category === 'engravings' })),
      h('div', { class: 'field' }, h('label', { for: `${fid}-t` }, 'Tags (comma separated)'), h('input', { id: `${fid}-t`, name: 'tags', type: 'text', value: String(v('tags', (a.tags ?? []).join(', '))) })),
      h('div', { class: 'field' }, h('label', { for: `${fid}-s` }, 'Source file path'), h('input', { id: `${fid}-s`, name: 'source', type: 'text', value: String(v('source', a.source ?? '')) })),
      h('label', { class: 'row hub-check', for: `${fid}-x` }, h('input', { id: `${fid}-x`, name: 'standIn', type: 'checkbox', checked: Boolean(vals ? vals.standIn : a.standIn) }), 'Stand-in'),
      h('div', { class: 'row' }, h('button', { type: 'submit' }, 'Save details'), h('button', { type: 'button', class: 'secondary', onclick: () => closeForm() }, 'Cancel')));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fdv = (n: string) => form.querySelector<HTMLInputElement>(`[name=${n}]`)!;
      if (a.category === 'engravings' && !fdv('credit').value.trim()) { err.textContent = 'Credit is required for engravings'; fdv('credit').focus(); return; }
      try {
        await api('/api/assets', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
          name: a.name, credit: fdv('credit').value.trim() || undefined, source: fdv('source').value.trim() || undefined,
          tags: fdv('tags').value.split(',').map((t) => t.trim()).filter(Boolean), standIn: fdv('standIn').checked,
        }) });
        form.remove();
        toast(`Saved details of ${a.name}`);
        refreshLibrary();
      } catch (e2) { err.textContent = (e2 as Error).message; }
    });
    actions.after(form);
    editBtn.setAttribute('aria-expanded', 'true');
    if (!vals) form.querySelector('input')!.focus();
  };
  const closeForm = () => { card.querySelector('form.hub-edit')?.remove(); editBtn.setAttribute('aria-expanded', 'false'); editBtn.focus(); };
  editBtn.addEventListener('click', () => (card.querySelector('form.hub-edit') ? closeForm() : openForm()));
  if (openEdit) openForm(openEdit);

  // Replace: drop a file onto the card. Keeps name, category and details.
  card.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); card.classList.add('is-over'); });
  card.addEventListener('dragleave', (e) => { if (!card.contains(e.relatedTarget as Node)) card.classList.remove('is-over'); });
  card.addEventListener('drop', async (e) => {
    e.preventDefault(); e.stopPropagation();
    card.classList.remove('is-over');
    const f = e.dataTransfer?.files[0];
    if (!f) return;
    const mime = mimeOf(f);
    if (!mime) { err.textContent = `Not an accepted file: ${f.name}`; return; }
    err.textContent = '';
    try {
      const an = await analyse(f, mime);
      const fd = new FormData();
      fd.append('file', new File([f], f.name, { type: mime }));
      fd.append('name', a.name); fd.append('category', a.category);
      fd.append('standIn', String(!!a.standIn));
      if (an.width) fd.append('width', String(an.width));
      if (an.height) fd.append('height', String(an.height));
      fd.append('warnings', JSON.stringify(an.warnings));
      await api('/api/assets', { method: 'POST', body: fd });
      toast(`Replaced ${a.name}${an.warnings.length ? ` (${an.warnings.length} warning${an.warnings.length > 1 ? 's' : ''})` : ''}`);
      refreshLibrary();
    } catch (e2) { err.textContent = `Not replaced: ${(e2 as Error).message}`; }
  });
  return card;
}

filterEl.addEventListener('input', renderLibrary);
window.addEventListener('lb:assets-updated', (e) => refreshLibrary((e as CustomEvent).detail ?? undefined));
refreshLibrary();
