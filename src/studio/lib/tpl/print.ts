/**
 * Print pieces in millimetres with 3 mm bleed (exported as PDF with TrimBox, or PNG at 300 dpi):
 * book card (I2), place card (K1), trial-day invite (H8), shelf sign (I3), lunch question card (I5),
 * tier card (M1), business card (M3), yearbook spread (J1).
 */
import { type Template, type Env, col, text, fit, photo, wordmark, measure, trim, hair, stock, grid, engraved } from './kit';
import { REAL, DRAFT } from './content';

const bird = { key: 'bird', label: 'Bird', kind: 'image' as const, value: 'bird-swallow', category: 'engravings' as const };
const pic = (value: string) => ({ key: 'photo', label: 'Photo', kind: 'image' as const, value, category: ['space', 'portraits'] as any });

/** Trim box in mm, with an inner margin. */
function box(e: Env, m: number) {
  const t = trim(e);
  return { x: t.x + m, y: t.y + m, w: t.w - 2 * m, h: t.h - 2 * m, t };
}

export const bookCard: Template = {
  id: 'book-card', label: 'Book card', use: 'I2: bookmark-size card that travels with a book',
  size: { mm: [60, 180] },
  fields: [
    { key: 'mode', label: 'Version', kind: 'choice', value: 'Filled in', options: ['Filled in', 'Blank to write on'] },
    { key: 'title', label: 'Book', kind: 'text', value: DRAFT.books[0].title },
    { key: 'by', label: 'Brought by', kind: 'text', value: DRAFT.books[0].by },
    { key: 'why', label: 'Why read it', kind: 'area', value: DRAFT.books[0].why },
    bird,
  ],
  draw(e, d) {
    stock(e, 'pop');
    const b = box(e, 7);
    engraved(e, e.imgs.bird, { x: b.x - 2, y: b.y, w: b.w + 8, h: 44 }, col(e, 'ink'), [0.2, 0]);
    let y = b.y + 56;
    if (d.mode === 'Blank to write on') {
      text(e, 'Brought by', b.x, y, b.w, { face: 'display', size: 7, italic: true });
      hair(e, b.x, y + 17, b.w, col(e, 'ink'));
      y += 30;
      text(e, 'Why read it', b.x, y, b.w, { face: 'display', size: 7, italic: true });
      for (let i = 1; i <= 7; i++) hair(e, b.x, y + 6 + i * 9, b.w, col(e, 'ink'));
    } else {
      const t = fit(e, d.title, b.w, 13, { maxLines: 3 });
      text(e, d.title, b.x, y, b.w, t);
      const ws = { face: 'display' as const, italic: true, size: 6.2, leading: 1.2 };
      const wh = measure(e, d.why, b.w, ws);
      const wy = b.y + b.h - 16 - wh;
      text(e, `Brought by ${d.by}, because`, b.x, wy - 7, b.w, { size: 3.2 });
      text(e, d.why, b.x, wy, b.w, ws);
    }
    wordmark(e, b.x, b.y + b.h - 5, 5);
    text(e, 'Take one, leave one.', b.x, b.y + b.h - 4.4, b.w, { size: 2.6, align: 'right' });
  },
};

export const placeCard: Template = {
  id: 'place-card', label: 'Place card', use: 'K1: on the lunch table for a newcomer (front of a tent card)',
  size: { mm: [100, 50] },
  fields: [
    { key: 'line', label: 'Line', kind: 'text', value: 'You’re expected.' },
    { key: 'name', label: 'Name', kind: 'text', value: 'Nour' },
    bird,
  ],
  draw(e, d) {
    // The newcomer's name is the card: set as big as it fits, on a green sheet, a pink bird beside it.
    stock(e, 'green');
    const b = box(e, 6);
    engraved(e, e.imgs.bird, { x: b.x + b.w - 40, y: b.y - 4, w: 46, h: b.h + 6 }, col(e, 'pop'), [1, 0.5]);
    text(e, d.line, b.x, b.y, b.w * 0.7, { size: 3.4 });
    const ns = fit(e, d.name, b.w * 0.72, 30, { maxLines: 1 });
    text(e, d.name, b.x, b.y + b.h - ns.size * 0.95, b.w * 0.72, ns);
  },
};

export const trialInvite: Template = {
  id: 'trial-invite', label: 'Trial-day invite', use: 'H8: postcard for guests at a Talk (A6)',
  size: { mm: [148, 105] },
  fields: [
    { key: 'title', label: 'Title', kind: 'text', value: 'Come for a day.' },
    { key: 'body', label: 'Text', kind: 'area', value: `${REAL.trial} On the house.` },
    pic('photo-table-noon'),
  ],
  draw(e, d) {
    const t = trim(e);
    const half = t.w * 0.48;
    stock(e, 'accent');
    const light = col(e, 'accent-ink');
    photo(e, e.imgs.photo, { x: 0, y: 0, w: t.x + half, h: t.y * 2 + t.h }, [0.4, 0.5]);
    const x = t.x + half + 9, w = t.w - half - 17;
    const ts = fit(e, d.title, w, 22, { maxLines: 3, maxH: t.h - 62, color: col(e, 'pop') });
    let y = t.y + 8;
    y += text(e, d.title, x, y, w, ts) + 5;
    text(e, d.body, x, y, w, { size: 3.6, leading: 1.4, color: light });
    text(e, REAL.hours, x, t.y + t.h - 21, w, { size: 3.2, color: col(e, 'green') });
    text(e, `${REAL.place} · ${REAL.site}`, x, t.y + t.h - 16, w, { size: 3.2, color: light });
  },
};

export const shelfSign: Template = {
  id: 'shelf-sign', label: 'Shelf sign', use: 'I3: above the book swap shelf (A5)',
  size: { mm: [148, 210] },
  fields: [
    { key: 'title', label: 'Title', kind: 'text', value: 'Take one, leave one.' },
    { key: 'body', label: 'Text', kind: 'area', value: 'Bring a book you learned something from. Write on its card who brought it and why.' },
    bird,
  ],
  draw(e, d) {
    stock(e, 'green');
    grid(e, 8, col(e, 'ink'), 0.12);
    const b = box(e, 13);
    const ts = fit(e, d.title, b.w, 40, { maxLines: 3 });
    const th = measure(e, d.title, b.w, ts);
    const bodyTop = b.y + b.h - 26;
    const titleTop = bodyTop - 10 - th;
    engraved(e, e.imgs.bird, { x: b.x + 10, y: b.y + 6, w: b.w + 20, h: titleTop - b.y - 4 }, col(e, 'ink'), [1, 1]);
    text(e, d.title, b.x, titleTop, b.w, ts);
    text(e, d.body, b.x, bodyTop, b.w * 0.8, { size: 4.4, leading: 1.4 });
    wordmark(e, b.x, b.y - 4, 6);
  },
};

export const questionCard: Template = {
  id: 'question-card', label: 'Lunch question card', use: 'I5: table card with the question of the week',
  size: { mm: [100, 150] },
  fields: [{ key: 'q', label: 'Question', kind: 'area', value: DRAFT.questions[1] }, bird],
  draw(e, d) {
    stock(e, 'accent');
    const b = box(e, 10);
    const ink = col(e, 'accent-ink');
    text(e, 'Question for the table', b.x, b.y, b.w, { size: 3.4, color: ink });
    const ts = fit(e, d.q, b.w, 20, { maxLines: 6, maxH: 82, color: ink, leading: 1.02 });
    text(e, d.q, b.x, b.y + 12, b.w, ts);
    engraved(e, e.imgs.bird, { x: b.x + b.w * 0.4, y: b.y + b.h - 46, w: b.w * 0.6 + 10, h: 50 }, col(e, 'pop'), [1, 1]);
  },
};

export const tierCard: Template = {
  id: 'tier-card', label: 'Membership card', use: 'M1: one card per tier, with its bird',
  size: { mm: [85, 55] },
  fields: [
    { key: 'tier', label: 'Tier', kind: 'choice', value: 'Raven', options: DRAFT.tiers.map((t) => t.name) },
    bird,
  ],
  draw(e, d) {
    const tier = DRAFT.tiers.find((t) => t.name === d.tier) ?? DRAFT.tiers[0];
    // Each tier gets its own sheet colour, so the three cards read as a set.
    const i = Math.max(0, DRAFT.tiers.indexOf(tier));
    const [role, birdRole, inkRole] = ([['accent', 'pop', 'accent-ink'], ['pop', 'ink', 'ink'], ['green', 'ink', 'ink']] as const)[i % 3];
    stock(e, role);
    const ink = col(e, inkRole);
    const b = box(e, 6);
    engraved(e, e.imgs.bird, { x: b.x + b.w * 0.45, y: b.y - 4, w: b.w * 0.62, h: b.h + 8 }, col(e, birdRole), [1, 0.5]);
    text(e, tier.name, b.x, b.y, b.w * 0.6, fit(e, tier.name, b.w * 0.6, 16, { maxLines: 2, color: ink }));
    text(e, `${tier.season} a month, per season`, b.x, b.y + b.h - 13.5, b.w * 0.5, { size: 2.6, color: ink });
    text(e, `${tier.monthly} month to month`, b.x, b.y + b.h - 9.4, b.w * 0.5, { size: 2.6, color: ink });
    text(e, 'excl. VAT', b.x, b.y + b.h - 5.3, b.w * 0.5, { size: 2.6, color: ink });
  },
};

export const businessCard: Template = {
  id: 'business-card', label: 'Business card', use: 'M3: front and back on one sheet (front shown)',
  size: { mm: [85, 55] },
  fields: [
    { key: 'name', label: 'Name', kind: 'text', value: 'Vicky Persyn' },
    { key: 'role', label: 'Role', kind: 'text', value: 'Founder' },
    { key: 'line', label: 'Descriptor', kind: 'text', value: 'Workspace for independents, Ghent' },
    bird,
  ],
  draw(e, d) {
    stock(e, 'accent');
    const light = col(e, 'accent-ink');
    const b = box(e, 6);
    engraved(e, e.imgs.bird, { x: b.x + b.w * 0.42, y: b.y - 4, w: b.w * 0.62, h: b.h * 0.8 }, col(e, 'pop'), [1, 0]);
    wordmark(e, b.x, b.y, 7, light);
    text(e, d.line, b.x, b.y + 9, b.w * 0.5, { size: 2.8, color: col(e, 'green') });
    text(e, d.name, b.x, b.y + b.h - 15, b.w, { face: 'display', size: 8.5, color: light });
    text(e, `${d.role} · ${REAL.place} · ${REAL.site}`, b.x, b.y + b.h - 4.5, b.w, { size: 2.6, color: light });
  },
};

export const yearbook: Template = {
  id: 'yearbook', label: 'Yearbook spread', use: 'J1: two pages, one member',
  size: { mm: [420, 297] },
  fields: [
    { key: 'name', label: 'Name', kind: 'text', value: 'Lotte' },
    { key: 'work', label: 'What they do', kind: 'text', value: 'Illustrator, member since 2023' },
    { key: 'brought', label: 'What they brought', kind: 'area', value: 'A drawing hour on Friday mornings, open to anyone who wants to sketch their ideas before pitching them.' },
    { key: 'learned', label: 'What they learned', kind: 'area', value: 'How to price a project instead of an hour. Pieter took her through his quotes over three lunches.' },
    { key: 'win', label: 'A win', kind: 'text', value: 'Her first book cover, for a Ghent publisher.' },
    pic('photo-book-swap'),
  ],
  draw(e, d) {
    const t = trim(e);
    const page = t.w / 2;
    stock(e, 'pop');
    photo(e, e.imgs.photo, { x: 0, y: 0, w: t.x + page, h: t.h + 2 * t.y });
    const x = t.x + page + 26, w = page - 52;
    let y = t.y + 30;
    const ns = fit(e, d.name, w, 110, { maxLines: 1 });
    y += text(e, d.name, x, y, w, ns) + 4;
    y += text(e, d.work, x, y, w, { size: 6 }) + 22;
    for (const [lead, body] of [['Brought', d.brought], ['Learned', d.learned], ['A win', d.win]] as const) {
      text(e, lead, x, y, 40, { face: 'display', italic: true, size: 12 });
      y += text(e, body, x + 40, y + 1.2, w - 40, { size: 7, leading: 1.45 }) + 14;
    }
    wordmark(e, x, t.y + t.h - 18, 6);
    text(e, 'Yearbook 2027', x, t.y + t.h - 17.5, w, { size: 4, align: 'right' });
  },
};

export const PRINT: Template[] = [bookCard, placeCard, trialInvite, shelfSign, questionCard, tierCard, businessCard, yearbook];
