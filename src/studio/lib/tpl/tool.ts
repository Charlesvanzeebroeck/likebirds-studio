/**
 * Client for the brand-asset tools (/tools/instagram, print, floorplan, slides, email).
 * One big live preview on the stage, every template of the tool as a filmstrip under it,
 * fields in the right panel. Drop or paste an image anywhere to use it in the current template.
 * Edits are kept per template in localStorage. Exports: PNG, PDF with bleed (print), deck PDF
 * (slides), HTML (email). Instagram also has a Month view: twelve posts in a phone grid.
 */
import { PDFDocument } from 'pdf-lib';
import { initialTokens, fetchTokens, fetchManifest, fontsReady, loadAsset, loadImage, type Img, type Tok } from '../render-kit';
import { assetsIn, resolveAsset, type Manifest, type Category } from '../../../lib/assets-core';
import { toast, download } from '../client';
import { canvasToPng, a3Geometry, a3Pdf } from '../export-still';
import { type Template, type Data, type Env, type Field, canvasSize, pxPerMm } from './kit';
import { INSTAGRAM, MONTH } from './instagram';
import { PRINT } from './print';
import { FLOORPLAN } from './floorplan';
import { SLIDES } from './slides';
import { EMAILS, type EmailTemplate } from './email';
import { pressAt, RUN } from '../press';
import { exportVideo, type Container } from '../export-video';

type ToolId = 'instagram' | 'print' | 'floorplan' | 'slides' | 'email';
const REGISTRY: Record<ToolId, (Template | EmailTemplate)[]> = { instagram: INSTAGRAM, print: PRINT, floorplan: FLOORPLAN, slides: SLIDES, email: EMAILS };

const root = document.querySelector<HTMLElement>('[data-tpl-tool]')!;
const tool = root.dataset.tplTool as ToolId;
const list = REGISTRY[tool];
const isEmail = tool === 'email';
const $ = <T extends Element>(s: string) => root.querySelector<T>(s)!;
const stageMain = $<HTMLElement>('[data-main]');
const strip = $<HTMLElement>('[data-strip]');
const fieldsEl = $<HTMLElement>('[data-fields]');
const nameEl = $<HTMLElement>('[data-name]');
const useEl = $<HTMLElement>('[data-use]');
const exportsEl = $<HTMLElement>('[data-exports]');

let tok: Tok = initialTokens();
let manifest: Manifest = { updatedAt: 0, assets: [] };
let current = 0;
let view: 'single' | 'month' = 'single';
const dropped = new Map<string, Img>();
let dropCount = 0;

// ------------------------------------------------------------------ state

const key = (id: string) => `lb-tpl:${tool}:${id}`;
const sharedKey = `lb-tpl:${tool}:shared`;
const defaults = (t: Template | EmailTemplate): Data => Object.fromEntries(t.fields.map((f) => [f.key, f.value]));
function loadData(t: Template | EmailTemplate): Data {
  let own: Data = {}, shared: Data = {};
  try { own = JSON.parse(localStorage.getItem(key(t.id)) ?? '{}'); shared = JSON.parse(localStorage.getItem(sharedKey) ?? '{}'); } catch { /* fresh */ }
  const d = { ...defaults(t), ...own };
  for (const f of t.fields) if (f.shared && shared[f.key] !== undefined) d[f.key] = shared[f.key];
  return d;
}
function saveData(t: Template | EmailTemplate, d: Data) {
  const own: Data = {}, shared: Data = JSON.parse(localStorage.getItem(sharedKey) ?? '{}');
  for (const f of t.fields) (f.shared ? shared : own)[f.key] = d[f.key];
  // dropped images live for the session only
  for (const k of Object.keys(own)) if (own[k]?.startsWith('drop:')) delete own[k];
  localStorage.setItem(key(t.id), JSON.stringify(own));
  localStorage.setItem(sharedKey, JSON.stringify(shared));
}
const data = new Map<string, Data>(list.map((t) => [t.id, loadData(t)]));

// ------------------------------------------------------------------ images

async function imagesFor(t: Template | EmailTemplate, d: Data): Promise<Record<string, Img | null>> {
  const out: Record<string, Img | null> = {};
  for (const f of t.fields) {
    if (f.kind !== 'image') continue;
    const v = d[f.key];
    out[f.key] = !v ? null : v.startsWith('drop:') ? dropped.get(v) ?? null : await loadAsset(v, manifest);
  }
  out.logo = await loadAsset('logo-wordmark', manifest);
  return out;
}

// ------------------------------------------------------------------ render

/** Render a canvas template into `canvas` so its long side is `maxPx` (0 = full size). */
async function render(t: Template, d: Data, canvas: HTMLCanvasElement, maxPx = 0) {
  return drawAt(t, d, canvas, maxPx, await imagesFor(t, d), -1);
}

/** Draw synchronously at press time `ms` (-1 = the printed sheet at rest). */
function drawAt(t: Template, d: Data, canvas: HTMLCanvasElement, maxPx: number, imgs: Record<string, Img | null>, ms: number) {
  const { W, H, u, bleed } = canvasSize(t);
  const s = maxPx ? Math.min(1, maxPx / Math.max(W, H)) : 1;
  const cw = Math.round(W * s), ch = Math.round(H * s);
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const e: Env = {
    ctx, tok, W: cw, H: ch, u: u * s, t: Math.max(0, ms),
    trim: { x: bleed * s, y: bleed * s, w: cw - 2 * bleed * s, h: ch - 2 * bleed * s },
    imgs, press: ms >= 0 ? pressAt(ms) ?? undefined : undefined,
  };
  ctx.clearRect(0, 0, cw, ch);
  t.draw(e, d);
  return e;
}

// ------------------------------------------------------------------ the press run (preview)

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const pressBar = document.createElement('div');
pressBar.className = 'tpl-press';
pressBar.innerHTML = `<button type="button" class="tpl-press__run">Run the press</button>
<input type="range" class="tpl-press__scrub" min="0" max="${RUN.rest}" step="10" value="${RUN.rest}" aria-label="Press run position">`;
const runBtn = pressBar.querySelector<HTMLButtonElement>('button')!;
const scrub = pressBar.querySelector<HTMLInputElement>('input')!;
let runId = 0;
let runImgs: Record<string, Img | null> | null = null;
const PLAY_PX = 1200;

function frame(ms: number) {
  const t = list[current];
  if (!isCanvasTpl(t) || !runImgs) return;
  const at = ms >= RUN.rest ? -1 : ms;
  drawAt(t, data.get(t.id)!, mainCanvas, at < 0 ? 1800 : PLAY_PX, runImgs, at);
  scrub.value = String(Math.min(ms, RUN.rest));
  pressBar.style.setProperty('--p', String(Math.min(1, ms / RUN.rest)));
}

async function runPress() {
  const t = list[current];
  if (!isCanvasTpl(t)) return;
  const id = ++runId;
  runImgs = await imagesFor(t, data.get(t.id)!);
  pressBar.classList.add('is-running');
  const t0 = performance.now();
  const tick = (now: number) => {
    if (id !== runId) return;
    const ms = now - t0;
    frame(ms);
    if (ms < RUN.rest) requestAnimationFrame(tick);
    else pressBar.classList.remove('is-running');
  };
  requestAnimationFrame(tick);
}
runBtn.addEventListener('click', runPress);
scrub.addEventListener('input', async () => {
  runId++;
  pressBar.classList.remove('is-running');
  const t = list[current];
  if (!isCanvasTpl(t)) return;
  runImgs ??= await imagesFor(t, data.get(t.id)!);
  frame(Number(scrub.value));
});
let playNext = !reduced;

const isCanvasTpl = (t: Template | EmailTemplate): t is Template => 'draw' in t;
const mainCanvas = document.createElement('canvas');
mainCanvas.className = 'tpl-main';
const mailFrame = document.createElement('iframe');
mailFrame.className = 'tpl-mail';
mailFrame.title = 'Email preview';
let mainEnv: Env | null = null;

function emailData(d: Data, t: EmailTemplate): Data {
  const out = { ...d };
  for (const f of t.fields) if (f.kind === 'image') {
    const v = d[f.key];
    const a = v && !v.startsWith('drop:') ? resolveAsset(v, manifest) : undefined;
    out[f.key] = a ? `/assets/${a.file}` : '';
  }
  return out;
}

let pending = 0;
async function renderMain() {
  const n = ++pending;
  const t = list[current];
  const d = data.get(t.id)!;
  if (view === 'month') { runId++; pressBar.hidden = true; return renderMonth(); }
  if (isCanvasTpl(t)) {
    if (mainCanvas.parentElement !== stageMain) stageMain.replaceChildren(mainCanvas);
    if (pressBar.parentElement !== root.querySelector('.tpl-stage')) stageMain.after(pressBar);
    pressBar.hidden = false;
    runId++; pressBar.classList.remove('is-running'); scrub.value = String(RUN.rest); pressBar.style.setProperty('--p', '1');
    const off = document.createElement('canvas');
    const e = await render(t, d, off, 1800);
    if (n !== pending) return;
    runImgs = e.imgs;
    mainCanvas.width = off.width; mainCanvas.height = off.height;
    mainCanvas.getContext('2d')!.drawImage(off, 0, 0);
    mainEnv = e;
    mainCanvas.style.aspectRatio = `${off.width} / ${off.height}`;
    mainCanvas.classList.toggle('is-draggable', !!t.pick);
    if (playNext) { playNext = false; runPress(); }
  } else {
    pressBar.hidden = true;
    if (mailFrame.parentElement !== stageMain) stageMain.replaceChildren(mailFrame);
    mailFrame.srcdoc = t.html(emailData(d, t), tok, location.origin);
  }
}

async function renderStrip() {
  if (isEmail) {
    strip.replaceChildren(...list.map((t, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'tpl-thumb tpl-thumb--text'; b.textContent = t.label;
      b.setAttribute('aria-pressed', String(i === current && view === 'single'));
      b.addEventListener('click', () => select(i));
      return b;
    }));
    return;
  }
  const items: HTMLElement[] = [];
  if (tool === 'instagram') {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tpl-thumb tpl-thumb--text';
    b.innerHTML = '<span>Month</span><small>12 posts</small>';
    b.setAttribute('aria-pressed', String(view === 'month'));
    b.addEventListener('click', () => { view = 'month'; syncPanel(); renderMain(); renderStrip(); });
    items.push(b);
  }
  for (const [i, t] of list.entries()) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tpl-thumb';
    b.setAttribute('aria-pressed', String(i === current && view === 'single'));
    const c = document.createElement('canvas');
    const cap = document.createElement('small'); cap.textContent = t.label;
    b.append(c, cap);
    b.addEventListener('click', () => select(i));
    items.push(b);
    render(t as Template, data.get(t.id)!, c, 260);
  }
  strip.replaceChildren(...items);
}

function select(i: number) {
  current = i; view = 'single'; playNext = !reduced;
  syncPanel(); renderMain(); renderStrip();
  localStorage.setItem(`lb-tpl:${tool}:current`, String(i));
}

// ------------------------------------------------------------------ month (Instagram)

async function renderMonth() {
  const phone = document.createElement('div');
  phone.className = 'tpl-phone';
  const head = document.createElement('div');
  head.className = 'tpl-phone__head';
  const av = document.createElement('canvas');
  const avT = INSTAGRAM.find((t) => t.id === 'ig-avatar')!;
  render(avT, data.get(avT.id)!, av, 160);
  head.append(av);
  const bio = document.createElement('div');
  bio.innerHTML = `<strong>likebirds.gent</strong><p>Coworking at the Eskimofabriek, Ghent.<br>Creative minds, serious about business.<br>Free trial day: likebirds.be</p>`;
  head.append(bio);
  const hl = document.createElement('div');
  hl.className = 'tpl-phone__hl';
  const hT = INSTAGRAM.find((t) => t.id === 'ig-highlight')!;
  for (const w of ['Talks', 'Books', 'Members', 'Try-out']) {
    const c = document.createElement('canvas');
    render(hT, { ...data.get(hT.id)!, word: w }, c, 120);
    const fig = document.createElement('figure'); fig.append(c); const cap = document.createElement('figcaption'); cap.textContent = w; fig.append(cap);
    hl.append(fig);
  }
  const grid = document.createElement('div');
  grid.className = 'tpl-phone__grid';
  for (const p of MONTH) {
    const t = INSTAGRAM.find((x) => x.id === p.tpl)!;
    const c = document.createElement('canvas');
    const b = document.createElement('button'); b.type = 'button'; b.append(c);
    b.title = `Open ${t.label}`;
    b.addEventListener('click', () => {
      // Open this post's copy in the editor.
      data.set(t.id, { ...data.get(t.id)!, ...p.data });
      saveData(t, data.get(t.id)!);
      select(INSTAGRAM.indexOf(t));
    });
    grid.append(b);
    render(t, { ...data.get(t.id)!, ...p.data }, c, 360);
  }
  phone.append(head, hl, grid);
  stageMain.replaceChildren(phone);
}

// ------------------------------------------------------------------ panel

function imageOptions(f: Extract<Field, { kind: 'image' }>) {
  const cats = (Array.isArray(f.category) ? f.category : f.category ? [f.category] : ['space', 'portraits', 'engravings']) as Category[];
  return cats.flatMap((c) => assetsIn(c, manifest));
}

function syncPanel() {
  const monthView = view === 'month';
  root.classList.toggle('is-month', monthView);
  const t = list[current];
  nameEl.textContent = monthView ? 'One month of Instagram' : t.label;
  useEl.textContent = monthView ? 'G1: twelve posts as they sit on the profile. Click a post to edit it.' : t.use;
  fieldsEl.replaceChildren();
  exportsEl.replaceChildren();
  if (monthView) {
    exportsEl.append(btn('Download all 12 as PNG', exportMonth));
    return;
  }
  const d = data.get(t.id)!;
  for (const f of t.fields) {
    if (f.hidden) continue;
    const wrap = document.createElement('div');
    wrap.className = 'field';
    const id = `f-${t.id}-${f.key}`;
    const label = document.createElement('label'); label.htmlFor = id; label.textContent = f.label;
    wrap.append(label);
    if (f.kind === 'text' || f.kind === 'area') {
      const inp = f.kind === 'area' ? document.createElement('textarea') : document.createElement('input');
      inp.id = id; inp.value = d[f.key] ?? '';
      if (f.kind === 'area') (inp as HTMLTextAreaElement).rows = Math.min(8, Math.max(3, Math.ceil((d[f.key] ?? '').length / 34)));
      inp.addEventListener('input', () => update(f.key, inp.value));
      wrap.append(inp);
    } else if (f.kind === 'choice') {
      const sel = document.createElement('select'); sel.id = id;
      for (const o of f.options) sel.add(new Option(o, o));
      sel.value = d[f.key];
      sel.addEventListener('change', () => update(f.key, sel.value));
      wrap.append(sel);
    } else {
      const grid = document.createElement('div');
      grid.className = 'tpl-images'; grid.id = id; grid.setAttribute('role', 'group');
      const opts = imageOptions(f as Extract<Field, { kind: 'image' }>);
      const choose = (v: string) => { update(f.key, v); syncPanel(); };
      const none = document.createElement('button');
      none.type = 'button'; none.className = 'tpl-img tpl-img--none'; none.textContent = 'None';
      none.setAttribute('aria-pressed', String(!d[f.key]));
      none.addEventListener('click', () => choose(''));
      grid.append(none);
      for (const a of opts) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'tpl-img'; b.title = a.base;
        b.style.backgroundImage = `url("/assets/${a.file}?v=${a.updatedAt}")`;
        b.setAttribute('aria-pressed', String(d[f.key] === a.base));
        b.setAttribute('aria-label', a.base);
        b.addEventListener('click', () => choose(a.base));
        grid.append(b);
      }
      for (const [k, im] of dropped) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'tpl-img'; b.title = im.name;
        b.style.backgroundImage = `url("${im.url}")`;
        b.setAttribute('aria-pressed', String(d[f.key] === k));
        b.addEventListener('click', () => choose(k));
        grid.append(b);
      }
      wrap.append(grid);
    }
    fieldsEl.append(wrap);
  }
  if (t.fields.some((f) => f.kind === 'image')) {
    const p = document.createElement('p'); p.className = 'muted tpl-hint';
    p.textContent = 'Drop or paste an image anywhere to use it here.';
    fieldsEl.append(p);
  }
  if (isCanvasTpl(t)) {
    exportsEl.append(btn('PNG', () => exportPng(t)));
    if ('px' in t.size) exportsEl.append(btn('Press run MP4', () => exportRun(t, 'mp4'), true), btn('WebM', () => exportRun(t, 'webm'), true));
    if ('mm' in t.size) exportsEl.append(btn('PDF with bleed', () => exportPdf(t), true));
    if (tool === 'slides') exportsEl.append(btn('Whole deck as PDF', exportDeck, true));
  } else {
    exportsEl.append(btn('Copy HTML', () => copyHtml(t)), btn('Download .html', () => downloadHtml(t), true));
  }
  exportsEl.append(btn('Reset this one', () => { data.set(t.id, defaults(t)); localStorage.removeItem(key(t.id)); syncPanel(); renderMain(); renderStrip(); }, true));
}

function btn(label: string, fn: () => void, secondary = false) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = label; if (secondary) b.className = 'secondary';
  b.addEventListener('click', fn);
  return b;
}

let stripTimer = 0;
function update(k: string, v: string) {
  const t = list[current];
  const d = { ...data.get(t.id)!, [k]: v };
  data.set(t.id, d);
  const f = t.fields.find((x) => x.key === k);
  if (f?.shared) for (const o of list) if (o !== t && o.fields.some((x) => x.key === k && x.shared)) data.set(o.id, { ...data.get(o.id)!, [k]: v });
  saveData(t, d);
  renderMain();
  clearTimeout(stripTimer);
  stripTimer = window.setTimeout(renderStrip, 400);
}

// ------------------------------------------------------------------ exports

const slug = (t: { id: string }) => `likebirds-${t.id}`;

async function exportPng(t: Template) {
  const c = document.createElement('canvas');
  await render(t, data.get(t.id)!, c, 0);
  download(await canvasToPng(c), `${slug(t)}.png`);
  toast(`${c.width} × ${c.height} px PNG`);
}

/** The press run as a video at full size: the sheet prints, then holds. */
async function exportRun(t: Template, container: Container) {
  const d = data.get(t.id)!;
  const imgs = await imagesFor(t, d);
  const { W, H } = canvasSize(t);
  const sheet = document.createElement('canvas');
  try {
    toast('Rendering the press run…');
    const { blob, frames } = await exportVideo({
      width: W, height: H, durationMs: RUN.video, container,
      draw: (ctx, ms) => {
        drawAt(t, d, sheet, 0, imgs, ms >= RUN.rest ? -1 : ms);
        ctx.drawImage(sheet, 0, 0);
      },
    });
    download(blob, `${slug(t)}-press.${container}`);
    toast(`${frames} frames, ${container.toUpperCase()}`);
  } catch (e) {
    toast(`Video export failed: ${(e as Error).message}`, 'error');
  }
}

async function exportPdf(t: Template) {
  if (!('mm' in t.size)) return;
  const g = a3Geometry({ widthMm: t.size.mm[0], heightMm: t.size.mm[1], bleedMm: t.size.bleedMm ?? 3, dpi: 300 });
  const blob = await a3Pdf(g, async (ctx) => {
    const c = document.createElement('canvas');
    await render(t, data.get(t.id)!, c, 0);
    ctx.drawImage(c, 0, 0, g.pagePx.w, g.pagePx.h);
  }, { title: `LikeBirds · ${t.label}` });
  download(blob, `${slug(t)}.pdf`);
  toast(`PDF ${t.size.mm[0]} × ${t.size.mm[1]} mm + ${t.size.bleedMm ?? 3} mm bleed`);
}

async function exportDeck() {
  const pdf = await PDFDocument.create();
  pdf.setTitle('LikeBirds · deck');
  for (const t of list as Template[]) {
    const c = document.createElement('canvas');
    await render(t, data.get(t.id)!, c, 0);
    const img = await pdf.embedPng(await (await canvasToPng(c)).arrayBuffer());
    const page = pdf.addPage([960, 540]);
    page.drawImage(img, { x: 0, y: 0, width: 960, height: 540 });
  }
  download(new Blob([(await pdf.save()) as BlobPart], { type: 'application/pdf' }), 'likebirds-deck.pdf');
  toast(`${list.length} slides as one PDF`);
}

async function exportMonth() {
  let i = 0;
  for (const p of MONTH) {
    const t = INSTAGRAM.find((x) => x.id === p.tpl)!;
    const c = document.createElement('canvas');
    await render(t, { ...data.get(t.id)!, ...p.data }, c, 0);
    download(await canvasToPng(c), `likebirds-month-${String(++i).padStart(2, '0')}-${t.id}.png`);
    await new Promise((r) => setTimeout(r, 250));
  }
  toast('12 posts downloaded');
}

function mailHtml(t: EmailTemplate) {
  return t.html(emailData(data.get(t.id)!, t), tok, location.origin);
}
async function copyHtml(t: EmailTemplate) {
  try { await navigator.clipboard.writeText(mailHtml(t)); toast('HTML copied. Host the images before sending.'); }
  catch { toast('Clipboard blocked: use Download .html', 'error'); }
}
function downloadHtml(t: EmailTemplate) {
  download(new Blob([mailHtml(t)], { type: 'text/html' }), `${slug(t)}.html`);
}

// ------------------------------------------------------------------ drop / paste

async function useFile(file: File) {
  if (!file.type.startsWith('image/')) return;
  const url = URL.createObjectURL(file);
  const el = await loadImage(url);
  if (!el) return toast('Could not read that image', 'error');
  const k = `drop:${++dropCount}`;
  dropped.set(k, { name: file.name || `pasted ${dropCount}`, el, url, isSvg: file.type === 'image/svg+xml' });
  const t = list[current];
  const f = t.fields.find((x) => x.kind === 'image' && !x.hidden);
  if (view === 'single' && f) { update(f.key, k); syncPanel(); toast(`Using ${file.name || 'the pasted image'} as ${f.label.toLowerCase()} (this session; add it to the Library to keep it)`); }
  else toast('Image ready: pick it in an image field');
}
window.addEventListener('dragover', (e) => { e.preventDefault(); root.classList.add('is-dropping'); });
window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) root.classList.remove('is-dropping'); });
window.addEventListener('drop', (e) => {
  e.preventDefault(); root.classList.remove('is-dropping');
  const f = e.dataTransfer?.files?.[0]; if (f) useFile(f);
});
window.addEventListener('paste', (e) => {
  const tgt = e.target as HTMLElement;
  if (tgt.closest('input, textarea')) return;
  const f = [...(e.clipboardData?.files ?? [])][0]; if (f) useFile(f);
});

// ------------------------------------------------------------------ direct manipulation (floorplan)

let dragState: { handle: string; x: number; y: number; start: Data } | null = null;
function toDesign(ev: PointerEvent) {
  const r = mainCanvas.getBoundingClientRect();
  const px = ((ev.clientX - r.left) / r.width) * mainCanvas.width, py = ((ev.clientY - r.top) / r.height) * mainCanvas.height;
  return { x: px / (mainEnv?.u ?? 1), y: py / (mainEnv?.u ?? 1) };
}
mainCanvas.addEventListener('pointerdown', (ev) => {
  const t = list[current];
  if (!isCanvasTpl(t) || !t.pick || !mainEnv) return;
  const p = toDesign(ev);
  const h = t.pick(mainEnv, data.get(t.id)!, p.x, p.y);
  if (!h) return;
  dragState = { handle: h, x: p.x, y: p.y, start: { ...data.get(t.id)! } };
  mainCanvas.setPointerCapture(ev.pointerId);
});
mainCanvas.addEventListener('pointermove', (ev) => {
  const t = list[current];
  if (!dragState || !isCanvasTpl(t) || !t.drag) return;
  const p = toDesign(ev);
  const nd = t.drag(dragState.start, dragState.handle, p.x - dragState.x, p.y - dragState.y);
  const f = t.fields.find((x) => x.shared);
  if (f) update(f.key, nd[f.key]);
});
mainCanvas.addEventListener('pointerup', () => { dragState = null; });

// ------------------------------------------------------------------ boot

async function boot() {
  manifest = await fetchManifest();
  await fontsReady(tok);
  const saved = Number(localStorage.getItem(`lb-tpl:${tool}:current`));
  if (Number.isInteger(saved) && saved >= 0 && saved < list.length) current = saved;
  if (tool === 'instagram' && localStorage.getItem(`lb-tpl:${tool}:current`) === null) view = 'month';
  syncPanel();
  await renderMain();
  await renderStrip();
  (window as any).__tpl = { ready: true, list, data, render, select, drawAt, imagesFor, frame, runPress, exportRun, setView: (v: 'single' | 'month') => { view = v; syncPanel(); renderMain(); renderStrip(); } };
}
window.addEventListener('lb:tokens-updated', async () => { tok = await fetchTokens(); renderMain(); renderStrip(); });
window.addEventListener('lb:assets-updated', async () => { manifest = await fetchManifest(); syncPanel(); renderMain(); renderStrip(); });
boot();

export { pxPerMm };
