/**
 * Slides, 1920×1080: the pitch deck skeleton (A1) in the house layout, and the speaker slide
 * for Talks (H7). Exported one by one as PNG or all together as one PDF.
 */
import { type Template, col, text, fit, paper, fill, photo, cutout, wordmark, measure, hair } from './kit';
import { REAL } from './content';

const S = { px: [1920, 1080] as [number, number] };
const M = 120;
const bird = { key: 'bird', label: 'Bird', kind: 'image' as const, value: 'bird-swallow', category: 'engravings' as const };
const pic = (value: string) => ({ key: 'photo', label: 'Photo', kind: 'image' as const, value, category: ['space', 'portraits'] as any });

export const cover: Template = {
  id: 'slide-cover', label: 'Cover', use: 'A1: opening slide',
  size: S,
  fields: [
    { key: 'title', label: 'Title', kind: 'text', value: 'A place to learn and grow.' },
    { key: 'sub', label: 'Subtitle', kind: 'text', value: 'A proposal for LikeBirds' },
    pic('photo-table-noon'),
  ],
  draw(e, d) {
    paper(e);
    photo(e, e.imgs.photo, { x: 820, y: 0, w: 1100, h: 1080 });
    const t = fit(e, d.title, 620, 190, { maxLines: 4 });
    const h = measure(e, d.title, 600, t);
    wordmark(e, M, M - 20, 44);
    text(e, d.title, M, 1080 - M - 70 - h, 600, t);
    text(e, d.sub, M, 1080 - M - 36, 600, { size: 30, color: col(e, 'accent') });
  },
};

export const numbers: Template = {
  id: 'slide-number', label: 'Big number', use: 'A1: the problem in one figure',
  size: S,
  fields: [
    { key: 'num', label: 'Figure', kind: 'text', value: '70 → 25' },
    { key: 'line', label: 'Line', kind: 'area', value: 'Members at the table, then and now. The space is the same; the reasons to come in changed.' },
  ],
  draw(e, d) {
    paper(e);
    const t = fit(e, d.num, 1920 - 2 * M, 460, { maxLines: 1 });
    text(e, d.num, M, 170, 1920 - 2 * M, t);
    text(e, d.line, M, 1080 - M - 120, 900, { size: 40, leading: 1.35 });
  },
};

export const quoteSlide: Template = {
  id: 'slide-quote', label: 'Quote + photo', use: 'A1: proof it is already true',
  size: S,
  fields: [
    { key: 'quote', label: 'Quote', kind: 'area', value: REAL.quotes[0].text },
    { key: 'name', label: 'Name', kind: 'text', value: `${REAL.quotes[0].name}, member` },
    pic('photo-table-noon'),
  ],
  draw(e, d) {
    paper(e, 'paper-alt', 0.2);
    photo(e, e.imgs.photo, { x: 0, y: 0, w: 760, h: 1080 }, [0.3, 0.5]);
    const q = `“${d.quote}”`;
    const t = fit(e, q, 960, 96, { maxLines: 6, maxH: 640, leading: 1.04 });
    const h = measure(e, q, 960, t);
    const top = (1080 - h) / 2 - 30;
    text(e, q, 860, top, 960, t);
    text(e, d.name, 860, top + h + 40, 960, { size: 30, color: col(e, 'ink-muted') });
  },
};

export const list: Template = {
  id: 'slide-list', label: 'Statement + list', use: 'A1: the idea, the programme formats',
  size: S,
  fields: [
    { key: 'title', label: 'Statement', kind: 'text', value: 'Learning already lives here.' },
    { key: 'items', label: 'Items (one per line)', kind: 'area', value: REAL.formats.map((f) => f.name).join('\n') },
    bird,
  ],
  draw(e, d) {
    paper(e);
    const t = fit(e, d.title, 720, 120, { maxLines: 4 });
    text(e, d.title, M, M, 720, t);
    cutout(e, e.imgs.bird, { x: M, y: 560, w: 520, h: 400 }, [0, 1]);
    const items = d.items.split('\n').map((s) => s.trim()).filter(Boolean);
    const lh = Math.min(150, (1080 - 2 * M) / Math.max(1, items.length));
    items.forEach((it, i) => {
      const y = M + i * lh;
      if (i) hair(e, 960, y - 10, 840);
      text(e, it, 960, y, 840, { face: 'display', size: Math.min(84, lh * 0.62) });
    });
  },
};

export const three: Template = {
  id: 'slide-three', label: 'Three touchpoints', use: 'A1: seeing it real',
  size: S,
  fields: [
    { key: 'title', label: 'Title', kind: 'text', value: 'Three places Vicky already uses.' },
    { key: 'a', label: 'First', kind: 'text', value: 'The homepage' },
    { key: 'b', label: 'Second', kind: 'text', value: 'One month of Instagram' },
    { key: 'c', label: 'Third', kind: 'text', value: 'The Talk poster' },
    { key: 'p1', label: 'Image 1', kind: 'image', value: 'photo-table-noon', category: ['space', 'layouts'] as any },
    { key: 'p2', label: 'Image 2', kind: 'image', value: 'photo-book-swap', category: ['space', 'layouts'] as any },
    { key: 'p3', label: 'Image 3', kind: 'image', value: 'bird-swallow', category: ['engravings', 'layouts'] as any },
  ],
  draw(e, d) {
    paper(e);
    text(e, d.title, M, 96, 1680, { face: 'display', size: 72 });
    const w = (1920 - 2 * M - 2 * 48) / 3;
    [['p1', d.a], ['p2', d.b], ['p3', d.c]].forEach(([k, label], i) => {
      const x = M + i * (w + 48);
      const r = { x, y: 260, w, h: 620 };
      if (e.imgs[k]?.name.startsWith('bird-')) { fill(e, col(e, 'paper-alt'), r); cutout(e, e.imgs[k], { x: x + 40, y: 300, w: w - 80, h: 540 }, [0.5, 0.5]); }
      else photo(e, e.imgs[k], r);
      text(e, label, x, 910, w, { face: 'display', size: 44 });
    });
  },
};

export const layers: Template = {
  id: 'slide-layers', label: 'Two layers', use: 'A1: low effort, Start and Ambition',
  size: S,
  fields: [
    { key: 'a', label: 'Start', kind: 'area', value: 'The new identity\nBook swap shelf\nLunch sharing\nMember book picks\nA monthly member Talk' },
    { key: 'b', label: 'Ambition', kind: 'area', value: 'Guest speakers\nA calendar planned with members\nThe yearbook\nPartner Talks' },
  ],
  draw(e, d) {
    paper(e, 'paper', 0.2);
    const half = 1920 / 2;
    fill(e, col(e, 'accent'), { x: half, y: 0, w: half, h: 1080 });
    const col1 = (x: number, title: string, body: string, ink: string) => {
      text(e, title, x, M, 700, { face: 'display', size: 120, color: ink });
      let y = 360;
      for (const l of body.split('\n').filter(Boolean)) y += text(e, l, x, y, 700, { face: 'display', size: 64, color: ink, leading: 1.02 }) + 34;
    };
    col1(M, 'Start', d.a, col(e, 'ink'));
    col1(half + M, 'Ambition', d.b, col(e, 'accent-ink'));
  },
};

export const closing: Template = {
  id: 'slide-close', label: 'Closing', use: 'A1: last slide',
  size: S,
  fields: [{ key: 'line', label: 'Line', kind: 'text', value: 'In good company.' }, bird],
  draw(e, d) {
    paper(e);
    cutout(e, e.imgs.bird, { x: 860, y: 90, w: 960, h: 860 }, [1, 0.5]);
    const t = fit(e, d.line, 900, 170, { maxLines: 2 });
    const h = measure(e, d.line, 900, t);
    text(e, d.line, M, 1080 - M - h, 900, t);
    wordmark(e, M, M - 20, 44);
  },
};

export const speaker: Template = {
  id: 'slide-speaker', label: 'Speaker title slide', use: 'H7: first slide for whoever hosts a Talk',
  size: S,
  fields: [
    { key: 'format', label: 'Format', kind: 'text', value: 'Show & tell' },
    { key: 'title', label: 'Title', kind: 'text', value: 'How I priced my first big project' },
    { key: 'host', label: 'Host', kind: 'text', value: 'Pieter, architect' },
    bird,
  ],
  draw(e, d) {
    paper(e);
    text(e, d.format, M, M, 1000, { size: 34, color: col(e, 'accent') });
    const t = fit(e, d.title, 1300, 150, { maxLines: 3 });
    const h = measure(e, d.title, 1300, t);
    text(e, d.title, M, 1080 - M - 80 - h, 1300, t);
    text(e, d.host, M, 1080 - M - 40, 1000, { size: 34 });
    cutout(e, e.imgs.bird, { x: 1420, y: 80, w: 420, h: 380 }, [1, 0]);
    wordmark(e, 1920 - M, 1080 - M - 40, 40, col(e, 'ink'), 'right');
  },
};

export const SLIDES: Template[] = [cover, numbers, quoteSlide, list, three, layers, closing, speaker];
