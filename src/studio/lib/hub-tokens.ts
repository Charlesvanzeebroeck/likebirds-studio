/**
 * Token editor for /hub/design-system. Reads and writes the whole tokens.json through
 * GET/PUT /api/tokens. Form inputs carry a JSON path (data-path); on save the latest
 * tokens.json is fetched, the form values are applied onto it and it is PUT back.
 */
import { getTokens, putTokens, toast } from './client';
import { h, nextId } from './hub-ui';

const root = document.querySelector<HTMLElement>('[data-token-editor]');
if (root) init(root);

type Path = (string | number)[];

function getPath(o: any, p: Path) { return p.reduce((a, k) => (a == null ? a : a[k]), o); }
function setPath(o: any, p: Path, v: unknown) {
  let cur = o;
  p.slice(0, -1).forEach((k) => { if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = {}; cur = cur[k]; });
  cur[p[p.length - 1]] = v;
}

const isHex = (v: string) => /^#[0-9a-f]{6}$/i.test(v.trim());
const expandHex = (v: string) => (/^#[0-9a-f]{3}$/i.test(v.trim()) ? '#' + v.trim().slice(1).split('').map((c) => c + c).join('') : v.trim());

/** Validate a tokens document the way store.writeTokens does, with readable messages. */
export function validateTokens(t: any): string | null {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return 'The document must be a JSON object';
  if (!t.meta?.activeDirection) return 'meta.activeDirection is missing';
  if (!t.shared || typeof t.shared !== 'object') return 'shared is missing';
  if (!t.directions || typeof t.directions !== 'object') return 'directions is missing';
  if (!t.directions[t.meta.activeDirection]) return `meta.activeDirection "${t.meta.activeDirection}" is not one of directions (${Object.keys(t.directions).join(', ')})`;
  return null;
}

function init(root: HTMLElement) {
  const sel = root.querySelector<HTMLSelectElement>('#te-direction')!;
  const form = root.querySelector<HTMLFormElement>('[data-form]')!;
  const errEl = root.querySelector<HTMLElement>('[data-error]')!;
  const dirtyEl = root.querySelector<HTMLElement>('[data-dirty]')!;
  const staleEl = root.querySelector<HTMLElement>('[data-stale]')!;
  const raw = root.querySelector<HTMLTextAreaElement>('#te-raw')!;
  const rawStatus = root.querySelector<HTMLElement>('[data-raw-status]')!;
  const rows = (g: string) => root.querySelector<HTMLElement>(`[data-group=${g}] [data-rows]`)!;
  let doc: any = null;
  let dirty = false;
  let rawDirty = false;

  const setDirty = (v: boolean) => { dirty = v; dirtyEl.hidden = !v; };

  async function load(keepDirection = true) {
    try { doc = await getTokens(); }
    catch (e) { errEl.textContent = `Could not load tokens: ${(e as Error).message}`; return; }
    const current = keepDirection && sel.value ? sel.value : doc.meta.activeDirection;
    sel.replaceChildren(...Object.entries<any>(doc.directions).map(([id, d]) =>
      h('option', { value: id, selected: id === current }, `${d.label ?? id}${id === doc.meta.activeDirection ? ' (active)' : ''}`)));
    render();
    raw.value = JSON.stringify(doc, null, 2);
    rawDirty = false;
    setDirty(false);
    staleEl.hidden = true;
  }

  function textInput(path: Path, label: string, opts: { kind?: 'color' | 'easing' | 'duration' | 'size' | 'any'; required?: boolean } = {}) {
    const id = nextId('te');
    const v = getPath(doc, path);
    const input = h('input', { id, type: 'text', value: v ?? '', 'data-path': JSON.stringify(path), 'data-kind': opts.kind ?? 'any', 'aria-label': label, spellcheck: 'false' });
    if (opts.required) input.required = true;
    return input;
  }

  function render() {
    const d = sel.value;
    const dir = doc.directions[d];
    // Colours
    rows('color').replaceChildren(...Object.keys(dir.color ?? {}).map((k) => colorRow(['directions', d, 'color', k], k)));
    // Families
    rows('family').replaceChildren(...Object.keys(dir.type?.family ?? {}).map((k) => {
      const input = textInput(['directions', d, 'type', 'family', k], `Font family ${k}`);
      return h('div', { class: 'hub-colorrow', style: 'grid-template-columns: 110px 1fr' }, h('label', { for: input.id }, k), input);
    }));
    // Scales
    const scaleRows: HTMLElement[] = [];
    for (const scale of ['web', 'social', 'print'] as const) {
      const s = dir.type?.[scale];
      if (!s) continue;
      scaleRows.push(h('p', { class: 'muted' }, `${scale}`));
      for (const step of Object.keys(s)) {
        const props = ['size', 'leading', 'tracking', 'weight'];
        scaleRows.push(h('div', { class: 'hub-kv' }, h('span', {}, step),
          props.map((p) => (p in s[step] ? textInput(['directions', d, 'type', scale, step, p], `${scale} ${step} ${p}`, { kind: p === 'size' ? 'size' : 'any', required: p === 'size' }) : h('span', {})))));
      }
    }
    rows('scale').replaceChildren(...scaleRows);
    // Space (shared)
    rows('space').replaceChildren(...Object.keys(doc.shared.space?.scale ?? {}).map((k) => {
      const input = textInput(['shared', 'space', 'scale', k], `space ${k}`, { kind: 'size', required: true });
      return h('div', { class: 'field' }, h('label', { for: input.id }, `space-${k}`), input);
    }), ...Object.keys(doc.shared.space?.section ?? {}).map((k) => {
      const input = textInput(['shared', 'space', 'section', k], `section ${k}`, { kind: 'size', required: true });
      return h('div', { class: 'field' }, h('label', { for: input.id }, `section-${k}`), input);
    }));
    // Motion (shared)
    rows('motion').replaceChildren(
      ...Object.keys(doc.shared.motion?.easing ?? {}).map((k) => {
        const input = textInput(['shared', 'motion', 'easing', k], `easing ${k}`, { kind: 'easing', required: true });
        return h('div', { class: 'hub-colorrow', style: 'grid-template-columns: 110px 1fr' }, h('label', { for: input.id }, `ease-${k}`), input);
      }),
      ...Object.keys(doc.shared.motion?.duration ?? {}).map((k) => {
        const input = textInput(['shared', 'motion', 'duration', k], `duration ${k}`, { kind: 'duration', required: true });
        return h('div', { class: 'hub-colorrow', style: 'grid-template-columns: 110px 1fr' }, h('label', { for: input.id }, `dur-${k}`), input);
      }));
  }

  function colorRow(path: Path, k: string) {
    const text = textInput(path, `Colour ${k}`, { kind: 'color', required: true });
    const value = String(getPath(doc, path) ?? '');
    const picker = h('input', { type: 'color', 'aria-label': `Pick colour ${k}`, value: isHex(expandHex(value)) ? expandHex(value) : '#000000', title: isHex(expandHex(value)) ? '' : 'Not a hex colour: edit the text field' });
    if (!isHex(expandHex(value))) picker.disabled = true;
    picker.addEventListener('input', () => { text.value = picker.value.toUpperCase(); setDirty(true); });
    text.addEventListener('input', () => { const v = expandHex(text.value); picker.disabled = !isHex(v); if (isHex(v)) picker.value = v; });
    return h('div', { class: 'hub-colorrow' }, h('label', { for: text.id }, k), picker, text);
  }

  function check(input: HTMLInputElement): string | null {
    const v = input.value.trim();
    if (!v) return input.required ? 'required' : null;
    switch (input.dataset.kind) {
      case 'color': return CSS.supports('color', v) ? null : 'not a CSS colour';
      case 'easing': return CSS.supports('transition-timing-function', v) ? null : 'not a CSS easing';
      case 'duration': return /^\d+(\.\d+)?(ms|s)$/.test(v) ? null : 'use e.g. 360ms';
      case 'size': return CSS.supports('font-size', v) || /^\d+(\.\d+)?pt$/.test(v) ? null : 'not a CSS size';
    }
    return null;
  }

  form.addEventListener('input', () => setDirty(true));
  sel.addEventListener('change', () => {
    if (dirty) { errEl.textContent = 'Save or revert your edits before switching the direction you edit.'; sel.value = sel.dataset.prev ?? sel.value; return; }
    sel.dataset.prev = sel.value; errEl.textContent = ''; render();
  });
  sel.addEventListener('focus', () => (sel.dataset.prev = sel.value));

  root.querySelector('[data-add-color] button')!.addEventListener('click', () => {
    const nameIn = root.querySelector<HTMLInputElement>('[data-add-color] input')!;
    const k = nameIn.value.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
    if (!k) { errEl.textContent = 'Type a role name for the new colour'; nameIn.focus(); return; }
    const path = ['directions', sel.value, 'color', k];
    if (rows('color').querySelector(`[data-path='${JSON.stringify(path)}']`)) { errEl.textContent = `Colour role "${k}" already exists`; return; }
    errEl.textContent = '';
    const row = colorRow(path, k);
    rows('color').append(row);
    nameIn.value = '';
    row.querySelector<HTMLInputElement>('input[type=text]')!.focus();
    setDirty(true);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.textContent = '';
    const inputs = [...form.querySelectorAll<HTMLInputElement>('input[data-path]')];
    const problems: string[] = [];
    for (const i of inputs) {
      const p = check(i);
      i.setAttribute('aria-invalid', p ? 'true' : 'false');
      if (p) problems.push(`${i.getAttribute('aria-label')}: ${p}`);
    }
    if (problems.length) { errEl.textContent = `Not saved. ${problems.join('; ')}`; inputs.find((i) => i.getAttribute('aria-invalid') === 'true')?.focus(); return; }
    try {
      const fresh = await getTokens();
      for (const i of inputs) setPath(fresh, JSON.parse(i.dataset.path!), i.value.trim());
      const msg = validateTokens(fresh);
      if (msg) throw new Error(msg);
      await putTokens(fresh);
      setDirty(false);
      toast('Tokens saved');
    } catch (err) { errEl.textContent = `Not saved: ${(err as Error).message}`; }
  });
  root.querySelector('[data-revert]')!.addEventListener('click', () => { load(); errEl.textContent = ''; });

  // Raw JSON
  raw.addEventListener('input', () => { rawDirty = true; });
  const parseRaw = (): any => {
    let t: any;
    try { t = JSON.parse(raw.value); }
    catch (e) { rawStatus.className = 'err'; rawStatus.textContent = `Invalid JSON: ${(e as Error).message}`; return null; }
    const msg = validateTokens(t);
    if (msg) { rawStatus.className = 'err'; rawStatus.textContent = `Invalid tokens: ${msg}`; return null; }
    return t;
  };
  root.querySelector('[data-validate]')!.addEventListener('click', () => {
    if (parseRaw()) { rawStatus.className = 'muted'; rawStatus.textContent = 'Valid JSON with meta.activeDirection, shared and directions.'; }
  });
  root.querySelector('[data-save-raw]')!.addEventListener('click', async () => {
    const t = parseRaw();
    if (!t) return;
    try { await putTokens(t); rawDirty = false; setDirty(false); rawStatus.className = 'muted'; rawStatus.textContent = 'Saved.'; toast('tokens.json saved'); }
    catch (e) { rawStatus.className = 'err'; rawStatus.textContent = `Not saved: ${(e as Error).message}`; }
  });
  root.querySelector('[data-reload-raw]')!.addEventListener('click', () => load());
  root.querySelector('[data-reload]')!.addEventListener('click', () => location.reload());

  // Specimens are rendered on the server from generated tokens: reload when tokens change,
  // unless that would throw away unsaved edits.
  window.addEventListener('lb:tokens-updated', () => {
    if (dirty || rawDirty) staleEl.hidden = false;
    else location.reload();
  });

  load(false);
}
