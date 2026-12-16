/**
 * Content forms for /hub/content. Field lists mirror the Zod schemas in src/content.config.ts
 * (enums as selects, arrays as line lists, booleans as checkboxes, copy `items` as rows).
 * Unknown keys of an entry are kept as they are when it is saved.
 */
import { api, listContent, putContent, deleteContent, getManifest, toast } from './client';
import { resolveAsset, type Manifest } from '../../lib/assets-core';
import { h, inlineConfirm, nextId } from './hub-ui';
import { slugify } from './hub-image';

type Kind = 'text' | 'textarea' | 'enum' | 'bool' | 'number' | 'list' | 'items' | 'asset';
type Field = { key: string; label: string; kind: Kind; required?: boolean; options?: readonly string[]; category?: string; help?: string };

const config = JSON.parse(document.getElementById('hub-content-config')!.textContent!) as { formats: string[] };
const STATUS: Field = { key: 'status', label: 'Status', kind: 'enum', required: true, options: ['real', 'placeholder'] };
const SOURCE: Field = { key: 'source', label: 'Source (where this content comes from)', kind: 'textarea', required: true };

const SCHEMAS: Record<string, { label: string; title: string[]; fields: Field[] }> = {
  programme: { label: 'Programme', title: ['title', 'format'], fields: [
    { key: 'format', label: 'Format', kind: 'enum', required: true, options: config.formats },
    { key: 'kind', label: 'Kind', kind: 'enum', required: true, options: ['learning', 'social'] },
    { key: 'title', label: 'Title', kind: 'text', required: true },
    { key: 'summary', label: 'Summary', kind: 'textarea', required: true },
    { key: 'date', label: 'Date', kind: 'text', help: 'ISO date like 2027-02-12, or [placeholder]' },
    { key: 'time', label: 'Time', kind: 'text', help: '12:30, or [placeholder]' },
    { key: 'host', label: 'Host', kind: 'text', help: 'member id, or [placeholder]' },
    { key: 'location', label: 'Location', kind: 'text' },
    { key: 'openToExternals', label: 'Open to externals', kind: 'bool' },
    { key: 'order', label: 'Order', kind: 'number' },
    STATUS, SOURCE,
  ] },
  members: { label: 'Members', title: ['name'], fields: [
    { key: 'name', label: 'Name', kind: 'text', required: true },
    { key: 'work', label: 'Work', kind: 'text', required: true },
    { key: 'gives', label: 'Brings to the table (one per line)', kind: 'list' },
    { key: 'seeks', label: 'Wants to learn (one per line)', kind: 'list' },
    { key: 'side', label: 'Side', kind: 'enum', options: ['experienced', 'newer'] },
    { key: 'optIn', label: 'Opted in to be shown with a face', kind: 'bool' },
    { key: 'portrait', label: 'Portrait asset', kind: 'asset', category: 'portraits' },
    { key: 'consentNote', label: 'Consent note', kind: 'text' },
    STATUS, SOURCE,
  ] },
  books: { label: 'Books', title: ['title'], fields: [
    { key: 'title', label: 'Title', kind: 'text', required: true },
    { key: 'author', label: 'Author', kind: 'text', required: true },
    { key: 'pickedBy', label: 'Picked by', kind: 'text', required: true, help: 'member id, or [placeholder]' },
    { key: 'why', label: 'Why', kind: 'textarea', required: true },
    { key: 'cover', label: 'Cover asset', kind: 'asset', category: 'covers' },
    STATUS, SOURCE,
  ] },
  quotes: { label: 'Quotes', title: ['name', 'text'], fields: [
    { key: 'text', label: 'Quote', kind: 'textarea', required: true },
    { key: 'name', label: 'Name', kind: 'text', required: true },
    { key: 'role', label: 'Role', kind: 'text' },
    { key: 'channel', label: 'Channel', kind: 'text', required: true, help: 'likebirds.be, Google review…' },
    { key: 'date', label: 'Date', kind: 'text' },
    { key: 'member', label: 'Member id', kind: 'text', help: 'when the quote is from a member' },
    STATUS, SOURCE,
  ] },
  copy: { label: 'Copy', title: ['label'], fields: [
    { key: 'label', label: 'Label (what this line is for)', kind: 'text', required: true },
    { key: 'text', label: 'Text', kind: 'textarea' },
    { key: 'items', label: 'Items', kind: 'items' },
    { key: 'alternatives', label: 'Alternatives (one per line)', kind: 'list' },
    { key: 'note', label: 'Note', kind: 'textarea' },
    STATUS, SOURCE,
  ] },
};
const COLLECTIONS = Object.keys(SCHEMAS);

const root = document.querySelector<HTMLElement>('[data-hub-content]')!;
const tabsEl = root.querySelector<HTMLElement>('.hub-tabs')!;
const listEl = root.querySelector<HTMLElement>('[data-list]')!;
const editorEl = root.querySelector<HTMLElement>('[data-editor]')!;

let collection = 'programme';
let entries: { id: string; data: any }[] = [];
let current: string | null | undefined; // undefined = nothing open, null = new entry
let manifest: Manifest = { updatedAt: 0, assets: [] };

const titleOf = (c: string, d: any) => {
  for (const k of SCHEMAS[c].title) if (d?.[k]) return String(d[k]);
  return '(untitled)';
};
const isPlaceholder = (d: any) => d?.status === 'placeholder';

function setHash() { history.replaceState(null, '', `#${collection}${current ? `/${current}` : ''}`); }

function renderTabs() {
  tabsEl.replaceChildren(...COLLECTIONS.map((c) => h('button', {
    type: 'button', role: 'tab', 'aria-selected': String(c === collection), tabindex: c === collection ? '0' : '-1', id: `tab-${c}`,
    onclick: () => switchTo(c),
    onkeydown: (e: Event) => {
      const k = (e as KeyboardEvent).key;
      if (k !== 'ArrowRight' && k !== 'ArrowLeft') return;
      const i = COLLECTIONS.indexOf(collection) + (k === 'ArrowRight' ? 1 : -1);
      switchTo(COLLECTIONS[(i + COLLECTIONS.length) % COLLECTIONS.length]);
      tabsEl.querySelector<HTMLElement>(`#tab-${collection}`)?.focus();
    },
  }, SCHEMAS[c].label)));
}

async function switchTo(c: string, open?: string | null) {
  collection = c;
  current = open;
  renderTabs();
  await loadList();
  if (open !== undefined) openEditor(open); else editorEl.replaceChildren(h('p', { class: 'muted' }, 'Pick an entry to edit, or add a new one.'));
  setHash();
}

async function loadList() {
  try { entries = await listContent(collection); }
  catch (e) { listEl.replaceChildren(h('li', { class: 'err' }, `Could not load ${collection}: ${(e as Error).message}`)); return; }
  entries.sort((a, b) => (a.data.order ?? 0) - (b.data.order ?? 0) || a.id.localeCompare(b.id));
  renderList();
}

function renderList() {
  if (!entries.length) { listEl.replaceChildren(h('li', { class: 'muted' }, 'No entries yet.')); return; }
  listEl.replaceChildren(...entries.map((e) => {
    const del = h('span', {}, h('button', { type: 'button', class: 'danger', onclick: () => inlineConfirm(del, `Delete ${e.id}?`, 'Delete', async () => {
      await deleteContent(collection, e.id);
      toast(`Deleted ${e.id}`);
      if (current === e.id) { current = undefined; editorEl.replaceChildren(h('p', { class: 'muted' }, 'Entry deleted.')); setHash(); }
      await loadList();
    }) }, 'Delete'));
    return h('li', { class: `hub-entry${current === e.id ? ' is-current' : ''}` },
      h('div', { class: 'hub-entry__title' },
        h('span', {}, titleOf(collection, e.data)),
        h('span', { class: 'row', style: 'gap:4px' }, h('code', {}, e.id), isPlaceholder(e.data) ? h('span', { class: 'hub-badge hub-badge--ph' }, '[placeholder]') : null,
          collection === 'members' && e.data.optIn ? h('span', { class: 'hub-badge hub-badge--ok' }, 'opt-in') : null)),
      h('div', { class: 'hub-entry__actions' },
        h('button', { type: 'button', class: 'secondary', 'aria-label': `Edit ${e.id}`, onclick: () => { current = e.id; openEditor(e.id); setHash(); renderList(); } }, 'Edit'),
        del));
  }));
}

// --- Editor -------------------------------------------------------------------
type Widget = { field: Field; el: HTMLElement; get: () => unknown; err: HTMLElement; focus: () => void };

function widget(f: Field, value: any, onChange: () => void): Widget {
  const id = nextId('cf');
  const err = h('span', { class: 'field-err', id: `${id}-err`, role: 'alert' });
  const help = f.help ? h('span', { class: 'muted', style: 'font-size:12px', id: `${id}-help` }, f.help) : null;
  const label = h('label', { for: id }, f.label, f.required ? ' *' : '');
  const describedby = [help && `${id}-help`, `${id}-err`].filter(Boolean).join(' ');
  let input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
  let get: () => unknown;
  let extra: HTMLElement | null = null;

  switch (f.kind) {
    case 'textarea':
      input = h('textarea', { id, 'aria-describedby': describedby, rows: 3 });
      input.value = value ?? '';
      get = () => input.value.trim() || undefined;
      break;
    case 'enum':
      input = h('select', { id, 'aria-describedby': describedby },
        f.required ? null : h('option', { value: '' }, '(none)'),
        value && !f.options!.includes(value) ? h('option', { value, selected: true }, `${value} (not in schema)`) : null,
        f.options!.map((o) => h('option', { value: o, selected: o === value }, o)));
      if (f.required && !value) (input as HTMLSelectElement).value = f.key === 'status' ? 'placeholder' : f.options![0];
      get = () => input.value || undefined;
      break;
    case 'bool': {
      const cb = h('input', { id, type: 'checkbox', checked: !!value, 'aria-describedby': describedby });
      cb.addEventListener('change', onChange);
      return { field: f, err, get: () => cb.checked, focus: () => cb.focus(),
        el: h('div', { class: 'field' }, h('label', { class: 'row hub-check', for: id }, cb, f.label), help, err) };
    }
    case 'number':
      input = h('input', { id, type: 'number', step: '1', value: value ?? 0, 'aria-describedby': describedby });
      get = () => (input.value === '' ? undefined : Number(input.value));
      break;
    case 'list':
      input = h('textarea', { id, rows: 3, 'aria-describedby': describedby });
      input.value = (value ?? []).join('\n');
      get = () => input.value.split(/\n|,/).map((s) => s.trim()).filter(Boolean);
      break;
    case 'asset': {
      const names = [...new Set(manifest.assets.filter((a) => a.category === f.category).map((a) => a.base))].sort();
      input = h('select', { id, 'aria-describedby': describedby },
        h('option', { value: '' }, '(none)'),
        value && !names.includes(value) ? h('option', { value, selected: true }, `${value} (not in library)`) : null,
        names.map((n) => h('option', { value: n, selected: n === value }, n)));
      const preview = h('div', { class: 'hub-portrait' });
      const showPreview = () => {
        const a = input.value ? resolveAsset(input.value, manifest) : undefined;
        preview.replaceChildren(a ? h('img', { src: `/assets/${a.file}?v=${a.updatedAt}`, alt: input.value }) : h('div', { class: 'hub-ph-box' }, input.value ? 'missing' : 'none'),
          h('span', { class: 'muted' }, names.length ? `${names.length} in ${f.category}` : `No ${f.category} in the library yet. Add them in the asset library.`));
      };
      input.addEventListener('change', showPreview);
      showPreview();
      extra = preview;
      get = () => input.value || undefined;
      break;
    }
    case 'items': {
      const rows = h('div', { class: 'hub-items' });
      const addRow = (it: any = {}) => {
        const rid = nextId('it');
        const mk = (k: string, lab: string) => h('div', { class: 'field' }, h('label', { for: `${rid}-${k}` }, lab), h('input', { id: `${rid}-${k}`, type: 'text', 'data-k': k, value: it[k] ?? '' }));
        const row: HTMLElement = h('div', { class: 'hub-itemrow' }, mk('label', 'Label *'), mk('value', 'Value'), mk('note', 'Note'),
          h('button', { type: 'button', class: 'secondary', 'aria-label': 'Move item up', onclick: () => { row.previousElementSibling?.before(row); onChange(); } }, '↑'),
          h('button', { type: 'button', class: 'secondary', 'aria-label': 'Move item down', onclick: () => { row.nextElementSibling?.after(row); onChange(); } }, '↓'),
          h('button', { type: 'button', class: 'danger', 'aria-label': 'Remove item', onclick: () => { row.remove(); onChange(); } }, 'Remove'));
        rows.append(row);
        return row;
      };
      (value ?? []).forEach((it: any) => addRow(it));
      const add = h('button', { type: 'button', class: 'secondary', onclick: () => { addRow().querySelector('input')!.focus(); onChange(); } }, 'Add item');
      return { field: f, err, focus: () => (rows.querySelector('input') ?? add).focus(),
        get: () => {
          const items = [...rows.children].map((r) => {
            const o: Record<string, string> = {};
            r.querySelectorAll<HTMLInputElement>('input').forEach((i) => { if (i.value.trim()) o[i.dataset.k!] = i.value.trim(); });
            return o;
          }).filter((o) => Object.keys(o).length);
          return items.length ? items : undefined;
        },
        el: h('fieldset', { class: 'field', style: 'border:1px solid #eee;border-radius:6px;padding:8px' }, h('legend', {}, f.label), rows, h('div', {}, add), err) };
    }
    default:
      input = h('input', { id, type: 'text', value: value ?? '', 'aria-describedby': describedby });
      get = () => input.value.trim() || undefined;
  }
  input.addEventListener('input', onChange);
  input.addEventListener('change', onChange);
  if (f.required) input.setAttribute('aria-required', 'true');
  return { field: f, err, get, focus: () => input.focus(), el: h('div', { class: 'field' }, label, input, help, extra, err) };
}

function validate(w: Widget): string | null {
  const v = w.get();
  const f = w.field;
  if (f.required && (v === undefined || v === '')) return 'Required';
  if (f.kind === 'enum' && v !== undefined && !f.options!.includes(v as string)) return `Must be one of: ${f.options!.join(', ')}`;
  if (f.kind === 'number' && v !== undefined && !Number.isFinite(v as number)) return 'Must be a number';
  if (f.kind === 'items' && Array.isArray(v) && v.some((o: any) => !o.label)) return 'Every item needs a label';
  return null;
}

function openEditor(id: string | null) {
  const schema = SCHEMAS[collection];
  const original = id ? entries.find((e) => e.id === id)?.data : {};
  if (id && !original) { editorEl.replaceChildren(h('p', { class: 'err' }, `No entry "${id}" in ${collection}.`)); return; }
  const warnEl = h('div', { class: 'hub-stack', style: 'gap:6px', 'aria-live': 'polite' });
  const widgets: Widget[] = [];
  const refreshWarnings = () => {
    const d = collect();
    const notes: HTMLElement[] = [];
    if (d.status === 'real' && JSON.stringify(d).includes('[placeholder]')) notes.push(h('p', { class: 'warn' }, 'Marked "real" but some text still contains [placeholder].'));
    if (collection === 'members') {
      notes.push(h('p', { class: 'warn' }, 'Only opt-in members are shown with a face. Vicky never appears as a face.'));
      if (d.portrait && !d.optIn) notes.push(h('p', { class: 'warn' }, 'Portrait set but not opted in: the site will not show it.'));
    }
    warnEl.replaceChildren(...notes);
  };
  const collect = () => {
    const out: any = { ...original };
    for (const w of widgets) {
      const v = w.get();
      if (v === undefined || (Array.isArray(v) && !v.length && w.field.kind !== 'list')) delete out[w.field.key];
      else out[w.field.key] = v;
    }
    return out;
  };
  for (const f of schema.fields) widgets.push(widget(f, (original as any)[f.key], refreshWarnings));

  const idId = nextId('cid');
  const idInput = h('input', { id: idId, type: 'text', spellcheck: 'false', 'aria-describedby': `${idId}-n` });
  const idNote = h('span', { class: 'muted', id: `${idId}-n`, style: 'font-size:12px' });
  let idTouched = false;
  const updateIdNote = () => {
    const s = slugify(idInput.value).replace(/\./g, '-');
    idNote.textContent = s ? `Saved as ${collection}/${s}.json${entries.some((e) => e.id === s) ? ' (exists: pick another id)' : ''}` : 'Id is required';
  };
  if (!id) {
    idInput.addEventListener('input', () => { idTouched = true; updateIdNote(); });
    const titleW = widgets.find((w) => w.field.key === schema.title[0]);
    titleW?.el.addEventListener('input', () => { if (!idTouched) { idInput.value = slugify(String(titleW.get() ?? '')).replace(/\./g, '-'); updateIdNote(); } });
    updateIdNote();
  }
  const formErr = h('p', { class: 'err', role: 'alert' });
  const form = h('form', { class: 'hub-cform', novalidate: true },
    h('div', { class: 'row', style: 'justify-content: space-between' },
      h('h2', { class: 'hub-title', style: 'margin:0' }, id ? `Edit ${collection}/${id}` : `New ${schema.label.toLowerCase()} entry`),
      id && isPlaceholder(original) ? h('span', { class: 'hub-badge hub-badge--ph' }, '[placeholder]') : null),
    id ? null : h('div', { class: 'field' }, h('label', { for: idId }, 'Id *'), idInput, idNote),
    warnEl,
    widgets.map((w) => w.el),
    h('div', { class: 'row' }, h('button', { type: 'submit' }, id ? 'Save changes' : 'Create entry'),
      h('button', { type: 'button', class: 'secondary', onclick: () => { current = undefined; editorEl.replaceChildren(h('p', { class: 'muted' }, 'Pick an entry to edit, or add a new one.')); setHash(); renderList(); } }, 'Close')),
    formErr);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    formErr.textContent = '';
    let first: Widget | null = null;
    for (const w of widgets) { const m = validate(w); w.err.textContent = m ?? ''; if (m && !first) first = w; }
    let targetId = id;
    if (!id) {
      targetId = slugify(idInput.value).replace(/\./g, '-');
      if (!targetId) { formErr.textContent = 'Id is required'; idInput.focus(); return; }
      if (entries.some((x) => x.id === targetId)) { formErr.textContent = `An entry "${targetId}" already exists in ${collection}`; idInput.focus(); return; }
    }
    if (first) { formErr.textContent = 'Fix the marked fields.'; first.focus(); return; }
    const btn = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
    btn.disabled = true;
    try {
      const res = await putContent(collection, targetId!, collect());
      toast(`Saved ${collection}/${res.id ?? targetId}`);
      current = res.id ?? targetId;
      setHash();
      await loadList();
      openEditor(current!);
    } catch (err) { formErr.textContent = `Not saved: ${(err as Error).message}`; btn.disabled = false; }
  });
  editorEl.replaceChildren(form);
  refreshWarnings();
}

root.querySelector('[data-new]')!.addEventListener('click', () => { current = null; openEditor(null); setHash(); renderList(); editorEl.querySelector<HTMLElement>('input, select, textarea')?.focus(); });
window.addEventListener('lb:assets-updated', (e) => { manifest = (e as CustomEvent).detail ?? manifest; });

(async () => {
  try { manifest = await getManifest(); } catch { /* asset pickers show "none" */ }
  const [c, id] = location.hash.slice(1).split('/');
  await switchTo(COLLECTIONS.includes(c) ? c : 'programme', id ? decodeURIComponent(id) : undefined);
  // Open the first entry so the editor pane is never empty.
  if (!id && entries.length) {
    current = entries[0].id;
    openEditor(current);
    renderList();
    setHash();
  }
})();
void api;
