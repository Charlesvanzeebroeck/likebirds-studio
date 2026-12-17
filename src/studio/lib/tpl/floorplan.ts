/**
 * Floorplan linework of the Eskimofabriek (C3, C4) and wayfinding signs (L1, L2).
 * The room layout is a draft until Vicky's real floorplan arrives: drag rooms on the canvas to
 * match it (0.5 m snap); the layout is shared by every template in this tool.
 */
import { inked, type Template, type Env, type Data, col, text, fit, paper, fill, measure, trim } from './kit';

type Room = { id: string; name: string; x: number; y: number; w: number; h: number; kind?: 'table' | 'shelf' | 'talk' | 'booths' | 'stairs' | 'desks' };
type Plan = { w: number; h: number; ground: Room[]; upstairs: Room[] };

export const DEFAULT_PLAN: Plan = {
  w: 32, h: 18,
  ground: [
    { id: 'table', name: 'The long table', x: 1, y: 1, w: 15, h: 7, kind: 'table' },
    { id: 'kitchen', name: 'Kitchen', x: 16, y: 1, w: 6, h: 7 },
    { id: 'booths', name: 'Phone booths', x: 22, y: 1, w: 5, h: 7, kind: 'booths' },
    { id: 'stairs', name: 'Stairs', x: 27, y: 1, w: 4, h: 7, kind: 'stairs' },
    { id: 'shelf', name: 'The shelf', x: 1, y: 8, w: 6, h: 9, kind: 'shelf' },
    { id: 'talk', name: 'Talk corner', x: 7, y: 8, w: 10, h: 9, kind: 'talk' },
    { id: 'entrance', name: 'Entrance', x: 17, y: 8, w: 6, h: 9 },
    { id: 'meeting', name: 'Meeting room', x: 23, y: 8, w: 8, h: 9, kind: 'table' },
  ],
  upstairs: [
    { id: 'quiet', name: 'Quiet desks', x: 1, y: 1, w: 21, h: 16, kind: 'desks' },
    { id: 'focus', name: 'Focus room', x: 22, y: 1, w: 9, h: 8, kind: 'table' },
    { id: 'roof', name: 'To the rooftop', x: 22, y: 9, w: 9, h: 8, kind: 'stairs' },
  ],
};

const planField = { key: 'plan', label: 'Layout', kind: 'text' as const, value: JSON.stringify(DEFAULT_PLAN), shared: true, hidden: true };
const parse = (d: Data): Plan => { try { return { ...DEFAULT_PLAN, ...JSON.parse(d.plan) }; } catch { return DEFAULT_PLAN; } };

/** Plan placed in a rect (design units): returns scale (units per metre) and origin. */
function frameOf(p: Plan, r: { x: number; y: number; w: number; h: number }) {
  const k = Math.min(r.w / p.w, r.h / p.h);
  return { k, ox: r.x + (r.w - p.w * k) / 2, oy: r.y + (r.h - p.h * k) / 2 };
}

function lw(e: Env, mm: number) { return Math.max(1, mm * (e.u > 2 ? e.u : e.W / 400)); }

function furniture(e: Env, r: Room, f: { k: number; ox: number; oy: number }) {
  const { ctx } = e;
  const X = (m: number) => (f.ox + m * f.k) * e.u, Y = (m: number) => (f.oy + m * f.k) * e.u, K = f.k * e.u;
  ctx.save();
  ctx.strokeStyle = col(e, 'ink');
  ctx.lineWidth = lw(e, 0.18);
  ctx.globalAlpha = 0.8;
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  if (r.kind === 'table') {
    const tw = r.w * 0.72, th = Math.min(1.2, r.h * 0.2);
    ctx.strokeRect(X(cx - tw / 2), Y(cy - th / 2), tw * K, th * K);
    for (const s of [-1, 1]) ctx.strokeRect(X(cx - tw / 2), Y(cy + s * (th / 2 + 0.5) - 0.2), tw * K, 0.4 * K);
  } else if (r.kind === 'shelf') {
    for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.moveTo(X(r.x + 0.35), Y(r.y + 1 + i * (r.h - 2) / 8)); ctx.lineTo(X(r.x + 1.1), Y(r.y + 1 + i * (r.h - 2) / 8)); ctx.stroke(); }
    ctx.strokeRect(X(r.x + 0.3), Y(r.y + 0.8), 0.9 * K, (r.h - 1.6) * K);
  } else if (r.kind === 'talk') {
    for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) {
      ctx.beginPath(); ctx.arc(X(r.x + 2.2 + i * (r.w - 4) / 5), Y(r.y + r.h * 0.42 + row * 1.3), 0.32 * K, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.strokeRect(X(cx - 1), Y(r.y + 1.1), 2 * K, 0.6 * K);
  } else if (r.kind === 'booths') {
    for (let i = 0; i < 2; i++) ctx.strokeRect(X(r.x + 0.8 + i * (r.w / 2 - 0.2)), Y(r.y + 0.8), (r.w / 2 - 1.2) * K, 2 * K);
  } else if (r.kind === 'stairs') {
    for (let i = 0; i <= 10; i++) { ctx.beginPath(); ctx.moveTo(X(r.x + 0.8), Y(r.y + 0.8 + i * (r.h - 1.6) / 10)); ctx.lineTo(X(r.x + r.w - 0.8), Y(r.y + 0.8 + i * (r.h - 1.6) / 10)); ctx.stroke(); }
  } else if (r.kind === 'desks') {
    for (let row = 0; row < 3; row++) for (let i = 0; i < 4; i++) ctx.strokeRect(X(r.x + 1.5 + i * (r.w - 3) / 4), Y(r.y + 2 + row * (r.h - 4) / 2.6), ((r.w - 3) / 4 - 1) * K, 1.4 * K);
  }
  ctx.restore();
}

/** Linework: outer wall (heavy), room walls (light), furniture, names in the display italic. */
function drawPlan(e: Env, p: Plan, rooms: Room[], r: { x: number; y: number; w: number; h: number }, opts: { names?: boolean; mark?: string; nameSize?: number } = {}) {
  if (e.press) { inked(e, (q) => drawPlan(q, p, rooms, r, opts)); return; }
  const f = frameOf(p, r);
  const { ctx } = e;
  const X = (m: number) => (f.ox + m * f.k) * e.u, Y = (m: number) => (f.oy + m * f.k) * e.u, K = f.k * e.u;
  ctx.save();
  ctx.strokeStyle = col(e, 'ink');
  if (opts.mark) {
    const m = rooms.find((x) => x.id === opts.mark);
    if (m) { ctx.fillStyle = col(e, 'accent'); ctx.globalAlpha = 0.16; ctx.fillRect(X(m.x), Y(m.y), m.w * K, m.h * K); ctx.globalAlpha = 1; }
  }
  ctx.lineWidth = lw(e, 0.3);
  for (const rm of rooms) ctx.strokeRect(X(rm.x), Y(rm.y), rm.w * K, rm.h * K);
  for (const rm of rooms) furniture(e, rm, f);
  ctx.lineWidth = lw(e, 0.9);
  ctx.strokeRect(X(0.5), Y(0.5), (p.w - 1) * K, (p.h - 1) * K);
  // Tall factory windows along the top wall.
  ctx.lineWidth = lw(e, 0.2);
  for (let i = 0; i < 7; i++) { const wx = 2 + i * 4.2; ctx.clearRect(X(wx), Y(0.5) - lw(e, 0.9), 2.4 * K, lw(e, 0.9) * 2); ctx.strokeRect(X(wx), Y(0.35), 2.4 * K, 0.3 * K); }
  ctx.restore();
  if (opts.names !== false) {
    const size = opts.nameSize ?? f.k * 0.8;
    for (const rm of rooms) {
      if (rm.kind === 'stairs' && rm.w < 6) continue;
      const inset = rm.kind === 'shelf' ? 1.6 : 0.6;
      text(e, rm.name, f.ox + (rm.x + inset) * f.k, f.oy + (rm.y + rm.h - 0.6) * f.k - size * 1.1, rm.w * f.k, { face: 'display', italic: true, size, color: col(e, opts.mark === rm.id ? 'accent' : 'ink') });
    }
  }
  return f;
}

/** Plan linework for other renderers (Teaser): the layout saved in the Floorplan tool, else the draft. */
export function sharedPlan(): Plan {
  try { const v = JSON.parse(localStorage.getItem('lb-tpl:floorplan:shared') ?? '{}').plan; if (v) return { ...DEFAULT_PLAN, ...JSON.parse(v) }; } catch { /* draft */ }
  return DEFAULT_PLAN;
}
export function drawPlanLinework(e: Env, p: Plan, floor: 'ground' | 'upstairs', r: { x: number; y: number; w: number; h: number }) {
  drawPlan(e, p, p[floor], r, { names: true });
}

function pickRoom(p: Plan, rooms: Room[], r: { x: number; y: number; w: number; h: number }, x: number, y: number) {
  const f = frameOf(p, r);
  const mx = (x - f.ox) / f.k, my = (y - f.oy) / f.k;
  const hit = [...rooms].reverse().find((rm) => mx >= rm.x && mx <= rm.x + rm.w && my >= rm.y && my <= rm.y + rm.h);
  return hit ? `${hit.id}@${f.k}` : null;
}

/** `start` is the data at pointer-down; dx, dy are the total drag in design units. */
function moveRoom(start: Data, floor: 'ground' | 'upstairs', handle: string, dx: number, dy: number): Data {
  const p = parse(start);
  const [id, k] = handle.split('@');
  const rm = p[floor].find((x) => x.id === id);
  if (!rm) return start;
  const snap = (v: number) => Math.round(v * 2) / 2;
  rm.x = Math.max(0.5, Math.min(p.w - 0.5 - rm.w, snap(rm.x + dx / Number(k))));
  rm.y = Math.max(0.5, Math.min(p.h - 0.5 - rm.h, snap(rm.y + dy / Number(k))));
  return { ...start, plan: JSON.stringify(p) };
}

function planSheet(id: string, label: string, floor: 'ground' | 'upstairs', title: string): Template {
  const area = (e: Env) => { const t = trim(e); return { x: t.x + 18, y: t.y + 34, w: t.w - 36, h: t.h - 52 }; };
  return {
    id, label, use: 'C3: master linework (draft layout until the real floorplan). Drag rooms to move them.',
    size: { mm: [420, 297] },
    fields: [planField, { key: 'title', label: 'Title', kind: 'text', value: title }],
    draw(e, d) {
      paper(e, 'paper', 0.25);
      const t = trim(e);
      const p = parse(d);
      text(e, d.title, t.x + 18, t.y + 14, 300, { face: 'display', size: 13 });
      drawPlan(e, p, p[floor], area(e));
    },
    pick: (e, d, x, y) => pickRoom(parse(d), parse(d)[floor], area(e), x, y),
    drag: (d, h, dx, dy) => moveRoom(d, floor, h, dx, dy),
  };
}

export const ground = planSheet('plan-ground', 'Ground floor', 'ground', 'Eskimofabriek, ground floor');
export const upstairs = planSheet('plan-upstairs', 'Upstairs', 'upstairs', 'Upstairs');

export const crop: Template = {
  id: 'plan-crop', label: 'Crop for Instagram', use: 'C4 · G1: one room, for a post',
  size: { px: [1080, 1350] },
  fields: [planField, { key: 'room', label: 'Room', kind: 'choice', value: 'table', options: DEFAULT_PLAN.ground.map((r) => r.id) }, { key: 'line', label: 'Line', kind: 'text', value: 'Where lunch happens, every day at 12:30.' }],
  draw(e, d) {
    paper(e, 'paper', 0.3);
    const p = parse(d);
    const rm = p.ground.find((r) => r.id === d.room) ?? p.ground[0];
    // Zoom so the room fills about two thirds of the width, centred.
    const k = (1080 * 0.66) / rm.w;
    const pw = p.w * k, ph = p.h * k;
    const ox = 540 - (rm.x + rm.w / 2) * k, oy = 520 - (rm.y + rm.h / 2) * k;
    e.ctx.save();
    e.ctx.beginPath(); e.ctx.rect(0, 0, 1080 * e.u, 1000 * e.u); e.ctx.clip();
    drawPlan(e, p, p.ground, { x: ox, y: oy, w: pw, h: ph }, { names: false, mark: rm.id });
    e.ctx.restore();
    const t = fit(e, rm.name, 912, 130, { maxLines: 2 });
    const h = measure(e, rm.name, 912, t);
    text(e, rm.name, 84, 1350 - 84 - 60 - h, 912, t);
    text(e, d.line, 84, 1350 - 84 - 40, 912, { size: 30, color: col(e, 'ink-muted') });
  },
};

export const sign: Template = {
  id: 'plan-sign', label: 'Wayfinding sign', use: 'L1 · L2: A4 sign with where you are going',
  size: { mm: [297, 210] },
  fields: [
    planField,
    { key: 'line', label: 'Sign', kind: 'text', value: 'Upstairs. Quiet until noon.' },
    { key: 'arrow', label: 'Arrow', kind: 'choice', value: '↑', options: ['↑', '→', '←', '↓', 'none'] },
    { key: 'room', label: 'Mark on plan', kind: 'choice', value: 'stairs', options: DEFAULT_PLAN.ground.map((r) => r.id) },
  ],
  draw(e, d) {
    paper(e, 'paper', 0.2);
    const t = trim(e);
    const p = parse(d);
    const x = t.x + 20, w = t.w * 0.5;
    if (d.arrow !== 'none') text(e, d.arrow, x - 2, t.y + 12, 80, { face: 'display', size: 46, color: col(e, 'accent') });
    const ts = fit(e, d.line, w, 34, { maxLines: 4 });
    const h = measure(e, d.line, w, ts);
    text(e, d.line, x, t.y + t.h - 22 - h, w, ts);
    fill(e, col(e, 'paper-alt'), { x: t.x + t.w * 0.56, y: 0, w: t.w * 0.44 + t.x * 2, h: t.h + t.y * 2 });
    drawPlan(e, p, p.ground, { x: t.x + t.w * 0.58, y: t.y + 20, w: t.w * 0.4, h: t.h - 40 }, { names: false, mark: d.room });
  },
};

export const FLOORPLAN: Template[] = [ground, upstairs, crop, sign];
