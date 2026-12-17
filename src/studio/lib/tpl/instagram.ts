/**
 * Instagram kit (deliverables G1–G4, H3, I6): posts 1080×1350, stories 1080×1920,
 * highlight covers and the profile picture 1080×1080. Plus MONTH: one month of 12 posts.
 */
import { type Template, type Env, type Data, col, text, fit, fitTitle, paper, fill, photo, cutout, wordmark, circleClip, measure } from './kit';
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
    paper(e);
    const t = fitTitle(e, d.title, 1080 - 2 * M, 260, { maxLines: 2 });
    const th = measure(e, d.title, 1080 - 2 * M, t);
    const footTop = 1350 - M - 84;
    const titleTop = footTop - 56 - th;
    cutout(e, e.imgs.bird, { x: 180, y: 70, w: 1000, h: titleTop + t.size * 0.3 - 70 }, [1, 1]);
    wordmark(e, M, M - 10, 40);
    text(e, d.title, M, titleTop, 1080 - 2 * M, t);
    foot(e, d.when, d.where, M, 1350 - M);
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
    pic('photo-book-swap'),
    bird(),
  ],
  draw(e, d) {
    if (d.layout === 'Type') {
      // Type-led: the title as the cover, the bird underneath, the reason as the voice.
      paper(e, 'paper-alt', 0.3);
      const w = 1080 - 2 * M;
      text(e, `Brought by ${d.by}`, M, M, w, { size: 28, color: col(e, 'accent') });
      const t = fit(e, d.title, w, 190, { maxLines: 3 });
      const th = text(e, d.title, M, M + 70, w, t);
      text(e, d.author, M, M + 90 + th, w, { size: 32, color: col(e, 'ink-muted') });
      const why = `“${d.why}”`;
      const ws = { size: 36, face: 'display' as const, italic: true, leading: 1.25 };
      const wh = measure(e, why, w * 0.62, ws);
      text(e, why, M, 1350 - M - wh, w * 0.62, ws);
      cutout(e, e.imgs.bird, { x: 1080 - M - 330, y: 1350 - M - 330, w: 330 + M * 0.6, h: 330 }, [1, 1]);
      return;
    }
    paper(e, 'paper', 0);
    photo(e, e.imgs.photo, { x: 0, y: 0, w: 1080, h: 760 }, [0.5, 0.35]);
    const x = M, w = 1080 - 2 * M;
    let y = 820;
    const t = fit(e, d.title, w, 120, { maxLines: 2 });
    y += text(e, d.title, x, y, w, t) + 14;
    text(e, d.author, x, y, w, { size: 32, color: col(e, 'ink-muted') });
    const why = `“${d.why}”`;
    const ws = { size: 34, face: 'display' as const, italic: true, leading: 1.25 };
    const wh = measure(e, why, w * 0.86, ws);
    text(e, why, x, 1350 - M - 46 - wh, w * 0.86, ws);
    text(e, `Brought by ${d.by}`, x, 1350 - M - 34, w, { size: 28, color: col(e, 'accent') });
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
    paper(e, 'paper-alt', 0.25);
    const w = 1080 - 2 * M;
    const q = `“${d.quote}”`;
    const t = fit(e, q, w, 104, { maxLines: 7, maxH: 820, leading: 1.04 });
    const h = measure(e, q, w, t);
    const top = 170 + (860 - h) / 2;
    text(e, q, M, top, w, t);
    text(e, d.name, M, top + h + 40, w, { size: 30, color: col(e, 'ink-muted') });
    cutout(e, e.imgs.bird, { x: 1080 - M - 260, y: 1350 - M - 210, w: 260, h: 210 }, [1, 1]);
    wordmark(e, M, 1350 - M - 42, 40);
  },
};

export const moment: Template = {
  id: 'ig-moment', label: 'Moment', use: 'G1: the table at noon, the space, a detail',
  size: POST,
  fields: [
    { key: 'line', label: 'Line', kind: 'text', value: 'Community lunch.' },
    { key: 'sub', label: 'Second line', kind: 'text', value: REAL.lunch },
    pic('photo-table-noon'),
  ],
  draw(e, d) {
    paper(e, 'paper', 0);
    photo(e, e.imgs.photo, { x: 0, y: 0, w: 1080, h: 1090 });
    text(e, d.line, M, 1140, 1080 - 2 * M, { face: 'display', size: 64, leading: 1 });
    text(e, d.sub, M, 1218, 1080 - 2 * M, { size: 30, color: col(e, 'ink-muted') });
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
    fill(e, col(e, 'accent'));
    const ink = col(e, 'accent-ink');
    const w = 1080 - 2 * M;
    const s = `${d.a} brings ${d.aGives}. ${d.b} brings ${d.bGives}.`;
    const t = fit(e, s, w, 140, { maxLines: 7, maxH: 820, leading: 1.04, color: ink });
    text(e, s, M, 300, w, t);
    cutout(e, e.imgs.bird, { x: M, y: 70, w: 230, h: 190 }, [0, 0], { alpha: 0.95 });
    text(e, 'The exchange, at the noon table.', M, 1350 - M - 40, w, { size: 30, color: ink });
  },
};

export const storyTalk: Template = {
  id: 'story-talk', label: 'Story · Talk', use: 'G3 · H3: story for a programme session',
  size: STORY,
  fields: [
    { key: 'title', label: 'Title', kind: 'text', value: "Let's talk about" },
    { key: 'sub', label: 'Topic', kind: 'text', value: 'Tax optimisation, with an outside expert.' },
    { key: 'when', label: 'When', kind: 'text', value: 'Thursday 18 February, 12:30' },
    pic('photo-table-noon'),
  ],
  draw(e, d) {
    paper(e);
    photo(e, e.imgs.photo, { x: 0, y: 0, w: 1080, h: 1020 }, [0.35, 0.5]);
    const w = 1080 - 2 * M;
    const t = fit(e, d.title, w, 200, { maxLines: 2 });
    let y = 1080;
    y += text(e, d.title, M, y, w, t) + 22;
    text(e, d.sub, M, y, w * 0.9, { size: 40, leading: 1.3 });
    foot(e, d.when, REAL.place, M, 1920 - 260, 34);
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
    fill(e, col(e, 'accent'));
    const ink = col(e, 'accent-ink');
    const w = 1080 - 2 * M;
    const t = fit(e, d.q, w, 150, { maxLines: 6, maxH: 900, color: ink, leading: 1.02 });
    const h = measure(e, d.q, w, t);
    text(e, 'Question for the table', M, 300, w, { size: 34, color: ink });
    text(e, d.q, M, 380, w, t);
    cutout(e, e.imgs.bird, { x: 1080 - M - 420, y: 380 + h + 80, w: 420, h: 1920 - 260 - (380 + h + 80) }, [1, 1]);
    text(e, 'Answer at lunch, 12:30.', M, 1920 - 260 - 48, w, { size: 34, color: ink });
  },
};

export const highlight: Template = {
  id: 'ig-highlight', label: 'Highlight cover', use: 'G4: Talks, Books, Members, Try-out',
  size: SQUARE,
  fields: [{ key: 'word', label: 'Highlight', kind: 'choice', value: 'Talks', options: ['Talks', 'Books', 'Members', 'Try-out', 'Lunch'] }],
  draw(e, d) {
    fill(e, col(e, 'accent'));
    const t = fit(e, d.word, 640, 300, { maxLines: 1, italic: true, color: col(e, 'accent-ink') });
    text(e, d.word, 220, 540 - t.size * 0.55, 640, { ...t, align: 'center' });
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
    fill(e, col(e, 'paper'));
    cutout(e, e.imgs.bird, { x: 60, y: 120, w: 1100, h: 900 }, [0.3, 0.5]);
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
  { tpl: 'ig-moment', data: { line: 'The shelf.', sub: 'Take one, leave one. Write why on its card.', photo: 'photo-book-swap' } },
  { tpl: 'ig-book', data: { title: DRAFT.books[2].title, author: DRAFT.books[2].author, by: `${DRAFT.books[2].by}, ${DRAFT.books[2].work}`, why: DRAFT.books[2].why } },
  { tpl: 'ig-quote', data: { quote: REAL.quotes[1].text, name: `${REAL.quotes[1].name}, ${REAL.quotes[1].role.toLowerCase()}` } },
  { tpl: 'ig-moment', data: { line: 'Show & tell, after.', sub: 'Six members, one question, honest feedback.' } },
  { tpl: 'ig-book', data: { title: DRAFT.books[3].title, author: DRAFT.books[3].author, by: `${DRAFT.books[3].by}, ${DRAFT.books[3].work}`, why: DRAFT.books[3].why, layout: 'Type' } },
];
