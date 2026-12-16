/**
 * Runs inside the Tool 3 preview frame (/tools/grid-frame). Exposes `window.lbGrid`, which the
 * parent tool page calls directly (same origin), and reports the frame's content height.
 */
import { makeRoom } from '../../design-system/components/motion/making-room';

export type GridApi = {
  addMember(): void;
  addChip(): void;
  removeAdded(animate?: boolean): void;
  replayMakingRoom(kind: 'member' | 'chip'): void;
  pullSlip(on?: boolean): void;
  replaySlip(): void;
  setReduced(on: boolean): void;
  setVars(vars: Record<string, string>): void;
  setPaper(direction: string): void;
  paperColors(): Record<string, string>;
};

const doc = document;
const root = doc.documentElement;
const exchange = () => doc.querySelector<HTMLElement>('[data-making-room="exchange"]');
const chipList = () => exchange()?.querySelector<HTMLElement>('[data-list="gives"]') ?? null;
let chipCount = 0;

function addMember() {
  const grid = exchange();
  const tpl = doc.getElementById('lb-new-member') as HTMLTemplateElement | null;
  if (!grid || !tpl) return;
  const card = (tpl.content.firstElementChild as HTMLElement).cloneNode(true) as HTMLElement;
  card.dataset.added = 'member';
  const at = Math.floor(grid.children.length / 2);
  makeRoom(grid, () => grid.insertBefore(card, grid.children[at] ?? null));
}

function addChip() {
  const list = chipList();
  if (!list) return;
  const li = doc.createElement('li');
  li.dataset.chip = '';
  li.dataset.added = 'chip';
  // Copy the scoped-style attribute of an existing chip so the new one gets the same styling.
  const ref = list.querySelector('li');
  if (ref) for (const a of Array.from(ref.attributes)) if (a.name.startsWith('data-astro-cid')) li.setAttribute(a.name, a.value);
  li.textContent = ['Newsletters', 'Video editing', 'Notion', 'Public speaking'][chipCount++ % 4];
  makeRoom(list, () => list.insertBefore(li, list.firstChild));
}

function removeAdded(animate = true) {
  const grids = new Set<Element>();
  doc.querySelectorAll('[data-added]').forEach((el) => el.parentElement && grids.add(el.parentElement));
  chipCount = 0;
  for (const g of grids) {
    const drop = () => g.querySelectorAll(':scope > [data-added]').forEach((el) => el.remove());
    if (animate) makeRoom(g, drop); else drop();
  }
}

function replayMakingRoom(kind: 'member' | 'chip') {
  doc.querySelectorAll(`[data-added="${kind}"]`).forEach((el) => el.remove());
  if (kind === 'chip') chipCount = 0;
  void root.offsetHeight;
  if (kind === 'member') addMember(); else addChip();
}

const books = () => Array.from(doc.querySelectorAll<HTMLElement>('.lb-book'));

function pullSlip(on?: boolean) {
  for (const b of books()) b.classList.toggle('is-pulled', on ?? !b.classList.contains('is-pulled'));
}

function replaySlip() {
  pullSlip(false);
  void root.offsetHeight;
  // Two frames so the "tucked" state is painted before pulling again.
  requestAnimationFrame(() => requestAnimationFrame(() => pullSlip(true)));
}

function setReduced(on: boolean) {
  root.toggleAttribute('data-reduced-motion', on);
}

function setVars(vars: Record<string, string>) {
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
}

/** Paper preset = a token direction; the site body carries data-direction. */
function setPaper(direction: string) {
  doc.body.dataset.direction = direction;
}

const COLOR_KEYS = ['paper', 'paper-alt', 'ink', 'ink-muted', 'rule', 'accent', 'accent-ink'];
function paperColors() {
  const cs = getComputedStyle(doc.body);
  return Object.fromEntries(COLOR_KEYS.map((k) => [`--lb-color-${k}`, cs.getPropertyValue(`--lb-color-${k}`).trim()]).filter(([, v]) => v));
}

const api: GridApi = { addMember, addChip, removeAdded, replayMakingRoom, pullSlip, replaySlip, setReduced, setVars, setPaper, paperColors };
(window as unknown as { lbGrid: GridApi }).lbGrid = api;

const q = new URLSearchParams(location.search);
if (q.get('reduced') === '1') setReduced(true);
if (q.get('paper')) setPaper(q.get('paper')!);

// Report the content height so the parent can size the (scaled) iframe.
const report = () => parent.postMessage({ type: 'lb-grid-height', height: Math.ceil(root.scrollHeight) }, location.origin);
new ResizeObserver(report).observe(doc.body);
report();
