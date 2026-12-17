/**
 * Instagram kit (deliverables G1–G4, H3, I6): posts 1080×1350, stories 1080×1920,
 * highlight covers and the profile picture 1080×1080. Plus MONTH: one month of 12 posts.
 */
import { type Template, type Env, type Data, col, text, fit, fitTitle, paper, fill, photo, wordmark, circleClip, measure, stock, grid, engraved, birdWindow } from './kit';
import { REAL, DRAFT } from './content';

const POST = { px: [1080, 1350] as [number, number] };
const STORY = { px: [1080, 1920] as [number, number] };
const SQUARE = { px: [1080, 1080] as [number, number] };
const M = 84; // outer margin

const bird = (key = 'bird', value = 'bird-swallow') => ({ key, label: 'Bird', kind: 'image' as const, value, category: 'engravings' as const });
const pic = (value = 'photo-table-noon', key = 'photo', label = 'Photo') => ({ key, label, kind: 'image' as const, value, category: ['space', 'portraits'] as any });

/** Two quiet lines at the foot: first in accent, second in ink. */
function foot(e: Env, a: string, b: string, x: number, bottom: number, size = 30, color?: string) {
  const lh = size * 1.4;
  text(e, a, x, bottom - lh * 2, 900, { size, color: color ?? col(e, 'accent') });
  text(e, b, x, bottom - lh, 900, { size, color: color ?? col(e, 'ink') });
}

export const talk: Template = {
  id: 'ig-talk', label: 'Talk announcement', use: 'G1 · H3: post for a programme session',
  size: POST,
  fields: [
    { key: 'title', label: 'Title', kind: 'text', value: 'Show & tell' },
    { key: 'when', label: 'When', kind: 'text', value: DRAFT.when },
    { key: 'where', label: 'Where', kind: 'text', value: `${REAL.place} · Guests welcome` },
    bird(),
  ],
  draw(e, d) {
    // Cobalt stock, the title in paper white at full width, a giant engraving in paper ink running off the sheet.
    stock(e, 'accent');
    const light = col(e, 'accent-ink');
    const t = fitTitle(e, d.title, 1080 - 2 * M, 300, { maxLines: 2, color: light, leading: 0.9 });
    const th = measure(e, d.title, 1080 - 2 * M, t);
    const footTop = 1350 - M - 84;
    const titleTop = footTop - 48 - th;
    engraved(e, e.imgs.bird, { x: 140, y: 40, w: 1160, h: titleTop + t.size * 0.35 - 40 }, light, [1, 1]);
    wordmark(e, M, M - 10, 40, light);
    text(e, d.title, M, titleTop, 1080 - 2 * M, t);
    text(e, d.where, M, 1350 - M - 42, 900, { size: 30, color: light });
    text(e, d.when, M, 1350 - M - 84, 900, { size: 30, color: col(e, 'green') });
  },
};

export const bookPick: Template = {
  id: 'ig-book', label: 'Book pick', use: 'G1 · I6: a member’s book from the shelf',
  size: POST,
  fields: [
    { key: 'title', label: 'Book', kind: 'text', value: DRAFT.books[0].title },
    { key: 'author', label: 'Author', kind: 'text', value: DRAFT.books[0].author },
    { key: 'by', label: 'Brought by', kind: 'text', value: `${DRAFT.books[0].by}, ${DRAFT.books[0].work}` },
    { key: 'why', label: 'Why read it', kind: 'area', value: DRAFT.books[0].why },
    { key: 'layout', label: 'Layout', kind: 'choice', value: 'Photo', options: ['Photo', 'Type'] },
    pic('photo-insp-shelf-reach'),
    bird(),
  ],
  draw(e, d) {
    const w = 1080 - 2 * M;
    const why = `“${d.why}”`;
    if (d.layout === 'Type') {
      // Type-led: lime stock, the title as the cover, the bird printed in cobalt.
      stock(e, 'green');
      text(e, `Brought by ${d.by}`, M, M, w, { size: 28 });
      const t = fit(e, d.title, w, 230, { maxLines: 3, leading: 0.9 });
      const th = text(e, d.title, M, M + 70, w, t);
      text(e, d.author, M, M + 96 + th, w, { size: 32 });
      const ws = { size: 36, face: 'display' as const, italic: true, leading: 1.25 };
      const wh = measure(e, why, w * 0.6, ws);
      text(e, why, M, 1350 - M - wh, w * 0.6, ws);
      engraved(e, e.imgs.bird, { x: 1080 - M - 380, y: 1350 - M - 420, w: 380 + M, h: 420 }, col(e, 'accent'), [1, 1]);
      return;
    }
    // Photo-led: the photograph on top, a pink sheet dealt over its foot carrying the title.
    paper(e, 'paper', 0);
    photo(e, e.imgs.photo, { x: 0, y: 0, w: 1080, h: 900 }, [0.5, 0.35]);
    stock(e, 'pop', { x: 0, y: 720, w: 1080, h: 630 });
    let y = 772;
    const t = fit(e, d.title, w, 140, { maxLines: 2, leading: 0.92 });
    y += text(e, d.title, M, y, w, t) + 12;
    text(e, d.author, M, y, w, { size: 32 });
    const ws = { size: 34, face: 'display' as const, italic: true, leading: 1.25 };
    const wh = measure(e, why, w * 0.86, ws);
    text(e, why, M, 1350 - M - 46 - wh, w * 0.86, ws);
    text(e, `Brought by ${d.by}`, M, 1350 - M - 34, w, { size: 28 });
  },
};

export const quote: Template = {
  id: 'ig-quote', label: 'Member quote', use: 'G1 · E7: what members say',
  size: POST,
  fields: [
    { key: 'quote', label: 'Quote', kind: 'area', value: REAL.quotes[0].text },
    { key: 'name', label: 'Name', kind: 'text', value: `${REAL.quotes[0].name}, ${REAL.quotes[0].role.toLowerCase()}` },
    bird(),
  ],
  draw(e, d) {
    // Pink stock, the quote huge in ink, the bird printed in cobalt.
    stock(e, 'pop');
    const w = 1080 - 2 * M;
    const q = `“${d.quote}”`;
    const t = fit(e, q, w, 130, { maxLines: 7, maxH: 860, leading: 0.98 });
    const h = measure(e, q, w, t);
    const top = 150 + (880 - h) / 2;
    text(e, q, M, top, w, t);
    text(e, d.name, M, top + h + 36, w, { size: 30 });
    engraved(e, e.imgs.bird, { x: 1080 - M - 300, y: 1350 - M - 250, w: 300 + M * 0.5, h: 250 }, col(e, 'accent'), [1, 1]);
    wordmark(e, M, 1350 - M - 42, 40);
  },
};

export const moment: Template = {
  id: 'ig-moment', label: 'Moment', use: 'G1: the table at noon, the space, a detail',
  size: POST,
  fields: [
    { key: 'line', label: 'Line', kind: 'text', value: 'Community lunch.' },
    { key: 'sub', label: 'Second line', kind: 'text', value: REAL.lunch },
    { key: 'frame', label: 'Frame', kind: 'choice', value: 'Bird window', options: ['Bird window', 'Full photo'] },
    pic('photo-table-noon'),
    { ...bird('cut', 'bird-swallow'), label: 'Window shape' },
  ],
  draw(e, d) {
    if (d.frame === 'Full photo') {
      paper(e, 'paper', 0);
      photo(e, e.imgs.photo, { x: 0, y: 0, w: 1080, h: 1090 });
      text(e, d.line, M, 1140, 1080 - 2 * M, { face: 'display', size: 64, leading: 1 });
      text(e, d.sub, M, 1218, 1080 - 2 * M, { size: 30, color: col(e, 'ink-muted') });
      return;
    }
    // The bird window: the photograph seen through a giant swallow cut out of cobalt stock.
    stock(e, 'accent');
    const light = col(e, 'accent-ink');
    birdWindow(e, e.imgs.cut, e.imgs.photo, { x: -60, y: 40, w: 1260, h: 1040 }, [0.5, 0.5]);
    const t = fit(e, d.line, 1080 - 2 * M, 120, { maxLines: 1, color: light });
    text(e, d.line, M, 1350 - M - 46 - t.size, 1080 - 2 * M, t);
    text(e, d.sub, M, 1350 - M - 36, 1080 - 2 * M, { size: 30, color: col(e, 'green') });
  },
};

export const exchange: Template = {
  id: 'ig-exchange', label: 'The exchange', use: 'G1 · F1: an experienced and a newer member',
  size: POST,
  fields: [
    { key: 'a', label: 'First member', kind: 'text', value: DRAFT.exchange.a },
    { key: 'aGives', label: 'Brings', kind: 'text', value: DRAFT.exchange.aGives },
    { key: 'b', label: 'Second member', kind: 'text', value: DRAFT.exchange.b },
    { key: 'bGives', label: 'Brings', kind: 'text', value: DRAFT.exchange.bGives },
    bird(),
  ],
  draw(e, d) {
    // Two sheets, two members: black for the one who has done it for years, green for the newcomer.
    paper(e, 'paper', 0);
    stock(e, 'accent', { x: 0, y: 0, w: 1080, h: 690 }, 0);
    stock(e, 'green', { x: 0, y: 660, w: 1080, h: 690 }, 1);
    const w = 1080 - 2 * M;
    const light = col(e, 'accent-ink');
    const a = `${d.a} brings ${d.aGives}.`, b = `${d.b} brings ${d.bGives}.`;
    const ta = fit(e, a, w, 120, { maxLines: 4, maxH: 470, leading: 0.98, color: light });
    const tb = fit(e, b, w, 120, { maxLines: 4, maxH: 470, leading: 0.98 });
    const sz = Math.min(ta.size, tb.size);
    const ha = measure(e, a, w, { ...ta, size: sz });
    text(e, a, M, 640 - M * 0.4 - ha, w, { ...ta, size: sz });
    text(e, b, M, 720, w, { ...tb, size: sz });
    engraved(e, e.imgs.bird, { x: 1080 - M - 220, y: M - 20, w: 220, h: 180 }, light, [1, 0]);
    text(e, 'The exchange, at the noon table.', M, 1350 - M - 40, w, { size: 30 });
  },
};

export const storyTalk: Template = {
  id: 'story-talk', label: 'Story · Talk', use: 'G3 · H3: story for a programme session',
  size: STORY,
  fields: [
    { key: 'title', label: 'Title', kind: 'text', value: "Let's talk about" },
    { key: 'sub', label: 'Topic', kind: 'text', value: 'Tax optimisation, with an outside expert.' },
    { key: 'when', label: 'When', kind: 'text', value: 'Thursday 18 February, 12:30' },
    pic('photo-insp-faces-behind-books'),
  ],
  draw(e, d) {
    paper(e, 'paper', 0);
    photo(e, e.imgs.photo, { x: 0, y: 0, w: 1080, h: 1080 }, [0.35, 0.5]);
    stock(e, 'accent', { x: 0, y: 980, w: 1080, h: 940 });
    const light = col(e, 'accent-ink');
    const w = 1080 - 2 * M;
    const t = fit(e, d.title, w, 230, { maxLines: 2, color: light, leading: 0.9 });
    let y = 1040;
    y += text(e, d.title, M, y, w, t) + 26;
    text(e, d.sub, M, y, w * 0.9, { size: 42, leading: 1.25, color: light });
    text(e, d.when, M, 1920 - 260 - 84, w, { size: 34, color: col(e, 'green') });
    text(e, REAL.place, M, 1920 - 260 - 38, w, { size: 34, color: light });
  },
};

export const storyQuestion: Template = {
  id: 'story-question', label: 'Story · Lunch question', use: 'G3 · I5: the question of the week',
  size: STORY,
  fields: [
    { key: 'q', label: 'Question', kind: 'area', value: DRAFT.questions[0] },
    bird(),
  ],
  draw(e, d) {
    // Lime stock on a grid, the question huge in ink, a pink bird to answer it.
    stock(e, 'green');
    grid(e, 60, col(e, 'ink'), 0.08);
    const w = 1080 - 2 * M;
    const t = fit(e, d.q, w, 170, { maxLines: 6, maxH: 920, leading: 0.96 });
    const h = measure(e, d.q, w, t);
    text(e, 'Question for the table', M, 300, w, { size: 34 });
    text(e, d.q, M, 380, w, t);
    engraved(e, e.imgs.bird, { x: 1080 - M - 520, y: 380 + h + 60, w: 520 + M, h: 1920 - 260 - (380 + h + 60) }, col(e, 'pop'), [1, 1]);
    text(e, 'Answer at lunch, 12:30.', M, 1920 - 260 - 48, w, { size: 34 });
  },
};

export const highlight: Template = {
  id: 'ig-highlight', label: 'Highlight cover', use: 'G4: Talks, Books, Members, Try-out',
  size: SQUARE,
  fields: [{ key: 'word', label: 'Highlight', kind: 'choice', value: 'Talks', options: ['Talks', 'Books', 'Members', 'Try-out', 'Lunch'] }],
  draw(e, d) {
    // One colour per highlight, so the row reads as a set of stock samples.
    const role = ({ Talks: 'accent', Books: 'pop', Members: 'green', 'Try-out': 'ink', Lunch: 'pop' } as Record<string, string>)[d.word] ?? 'accent';
    stock(e, role);
    const ink = role === 'green' || role === 'pop' ? col(e, 'ink') : col(e, 'accent-ink');
    const t = fit(e, d.word, 720, 320, { maxLines: 1, italic: true, color: ink });
    text(e, d.word, 180, 540 - t.size * 0.55, 720, { ...t, align: 'center' });
  },
};

export const avatar: Template = {
  id: 'ig-avatar', label: 'Profile picture', use: 'G4 · B3: the bird mark as avatar',
  size: SQUARE,
  fields: [bird()],
  draw(e) {
    fill(e, col(e, 'paper'));
    e.ctx.save();
    circleClip(e, 540, 540, 540);
    stock(e, 'accent');
    engraved(e, e.imgs.bird, { x: 40, y: 110, w: 1120, h: 920 }, col(e, 'accent-ink'), [0.3, 0.5]);
    e.ctx.restore();
  },
};

export const INSTAGRAM: Template[] = [talk, bookPick, quote, moment, exchange, storyTalk, storyQuestion, highlight, avatar];

/** One month of posts (G1): 4 book picks, 2 Talks + 1 recap, 2 lunch moments, 1 exchange, 1 quote, the shelf. */
export const MONTH: { tpl: string; data: Data }[] = [
  { tpl: 'ig-talk', data: { title: 'Show & tell', when: DRAFT.when } },
  { tpl: 'ig-book', data: { title: DRAFT.books[0].title, author: DRAFT.books[0].author, by: `${DRAFT.books[0].by}, ${DRAFT.books[0].work}`, why: DRAFT.books[0].why } },
  { tpl: 'ig-moment', data: {} },
  { tpl: 'ig-quote', data: {} },
  { tpl: 'ig-book', data: { title: DRAFT.books[1].title, author: DRAFT.books[1].author, by: `${DRAFT.books[1].by}, ${DRAFT.books[1].work}`, why: DRAFT.books[1].why, layout: 'Type' } },
  { tpl: 'ig-exchange', data: {} },
  { tpl: 'ig-talk', data: { title: "Let's talk about", when: 'Thursday 18 February, 12:30' } },
  { tpl: 'ig-moment', data: { line: 'The shelf.', sub: 'Take one, leave one. Write why on its card.', photo: 'photo-insp-reading-floor', frame: 'Full photo' } },
  { tpl: 'ig-book', data: { title: DRAFT.books[2].title, author: DRAFT.books[2].author, by: `${DRAFT.books[2].by}, ${DRAFT.books[2].work}`, why: DRAFT.books[2].why, photo: 'photo-insp-books-gaze' } },
  { tpl: 'ig-quote', data: { quote: REAL.quotes[1].text, name: `${REAL.quotes[1].name}, ${REAL.quotes[1].role.toLowerCase()}` } },
  { tpl: 'ig-moment', data: { line: 'Show & tell, after.', sub: 'Six members, one question, honest feedback.', photo: 'photo-insp-library-play', frame: 'Full photo' } },
  { tpl: 'ig-book', data: { title: DRAFT.books[3].title, author: DRAFT.books[3].author, by: `${DRAFT.books[3].by}, ${DRAFT.books[3].work}`, why: DRAFT.books[3].why, layout: 'Type' } },
];
