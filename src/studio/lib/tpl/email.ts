/**
 * Emails (E9, K3, H6, M3): try-out confirmation, next-day note, Talk invite, email signature.
 * Table-based HTML with inline styles so it survives Gmail and Outlook. Colours and faces from the
 * Linen tokens (with their system fallbacks, since most mail apps ignore web fonts).
 * `d.photo` arrives as a URL path (/assets/...). Images point at the studio while previewing; host them (e.g. on likebirds.be) before sending.
 */
import type { Tok } from '../render-kit';
import type { Field, Data } from './kit';
import { REAL, DRAFT } from './content';

export type EmailTemplate = { id: string; label: string; use: string; fields: Field[]; html(d: Data, tok: Tok, origin: string): string };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const q = (f: Record<string, string>) => Object.fromEntries(Object.entries(f ?? {}).map(([k, v]) => [k, String(v).replace(/"/g, "'")])) as Record<string, string>;
const paras = (s: string, style: string) => s.split(/\n{2,}/).map((p) => `<p style="${style}">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');

/** @font-face for the token fonts with absolute URLs (Apple Mail and the preview load them; others fall back to the stack). */
const faces = (tok: Tok, origin: string) => {
  const ff = (tok.type?.fontFiles ?? []) as { family: string; src: string; weight?: string; style?: string }[];
  return ff.length ? `<style>${ff.map((f) => `@font-face{font-family:'${f.family}';src:url(${origin}${f.src}) format('woff2');font-weight:${f.weight ?? 400};font-style:${f.style ?? 'normal'}}`).join('')}</style>` : '';
};

function shell(tok: Tok, origin: string, d: Data, inner: string) {
  const c = tok.color, f = q(tok.type.family);
  const img = d.photo ? `<tr><td><img src="${origin}${d.photo}" width="600" alt="" style="display:block;width:100%;height:auto;border:0"></td></tr>` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(d.subject ?? '')}</title>${faces(tok, origin)}</head>
<body style="margin:0;padding:0;background:${c['paper-alt']}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${c['paper-alt']}"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;background:${c.paper}">
<tr><td style="padding:36px 48px 28px;font-family:${f.display};font-size:26px;color:${c.ink}">LikeBirds</td></tr>
${img}
<tr><td style="padding:40px 48px 8px;font-family:${f.text};font-size:16px;line-height:1.55;color:${c.ink}">${inner}</td></tr>
<tr><td style="padding:24px 48px 40px;font-family:${f.text};font-size:13px;line-height:1.5;color:${c['ink-muted']}">${esc(REAL.place)} · ${esc(REAL.hours)}<br><a href="https://likebirds.be" style="color:${c.accent}">likebirds.be</a></td></tr>
</table></td></tr></table></body></html>`;
}

const h1 = (tok: Tok, s: string) => `<h1 style="margin:0 0 20px;font-family:${q(tok.type.family).hero ?? q(tok.type.family).display};font-weight:400;font-size:44px;line-height:1.02;color:${tok.color.ink}">${esc(s)}</h1>`;
const body = (tok: Tok, s: string) => paras(s, `margin:0 0 16px`);
const line = (tok: Tok, s: string) => `<p style="margin:24px 0 0;color:${tok.color.accent}">${esc(s)}</p>`;

const photo = (value: string): Field => ({ key: 'photo', label: 'Photo', kind: 'image', value, category: ['space', 'portraits'] as any });

export const tryOut: EmailTemplate = {
  id: 'mail-tryout', label: 'Try-out confirmation', use: 'E9 · K3: right after someone books a free trial day',
  fields: [
    { key: 'subject', label: 'Subject', kind: 'text', value: 'You’re expected on Tuesday' },
    { key: 'title', label: 'Title', kind: 'text', value: 'You’re expected.' },
    { key: 'body', label: 'Text', kind: 'area', value: `Your free trial day is on Tuesday 9 February. Come in from 08:00; someone will show you around, find you a desk and introduce you at the lunch table at 12:30.\n\nBring your laptop and, if you like, a book you learned something from for the shelf.` },
    { key: 'sign', label: 'Signed', kind: 'text', value: 'See you then, Vicky and Eva' },
    photo('photo-table-noon'),
  ],
  html: (d, tok, o) => shell(tok, o, d, h1(tok, d.title) + body(tok, d.body) + line(tok, d.sign)),
};

export const nextDay: EmailTemplate = {
  id: 'mail-nextday', label: 'Next-day note', use: 'E9 · K3: the morning after a trial day',
  fields: [
    { key: 'subject', label: 'Subject', kind: 'text', value: 'Thanks for yesterday' },
    { key: 'title', label: 'Title', kind: 'text', value: 'Thanks for yesterday.' },
    { key: 'body', label: 'Text', kind: 'area', value: `It was good to have you at the table. If you want to come back, the season memberships start from €185 a month, or €215 month to month.\n\nNext Thursday is Show & tell at 16:00: a member presents an idea or a question and the room gives honest feedback. You’re welcome to join.` },
    { key: 'sign', label: 'Signed', kind: 'text', value: 'Vicky' },
    photo(''),
  ],
  html: (d, tok, o) => shell(tok, o, d, h1(tok, d.title) + body(tok, d.body) + line(tok, d.sign)),
};

export const talkInvite: EmailTemplate = {
  id: 'mail-talk', label: 'Talk invite', use: 'E9 · H6: invite to a programme session, guests welcome',
  fields: [
    { key: 'subject', label: 'Subject', kind: 'text', value: 'Show & tell, Thursday 4 February' },
    { key: 'title', label: 'Title', kind: 'text', value: 'Show & tell' },
    { key: 'body', label: 'Text', kind: 'area', value: `${REAL.formats[0].summary}\n\n${DRAFT.when}, at the Eskimofabriek. Guests welcome: every guest gets a free trial day.` },
    { key: 'sign', label: 'Reply line', kind: 'text', value: 'Reply to this email to save a seat.' },
    photo('photo-insp-faces-behind-books'),
  ],
  html: (d, tok, o) => shell(tok, o, d, h1(tok, d.title) + body(tok, d.body) + line(tok, d.sign)),
};

export const signature: EmailTemplate = {
  id: 'mail-signature', label: 'Email signature', use: 'M3: paste into Gmail or Outlook settings',
  fields: [
    { key: 'name', label: 'Name', kind: 'text', value: 'Vicky Persyn' },
    { key: 'role', label: 'Role', kind: 'text', value: 'Founder' },
    { key: 'phone', label: 'Phone', kind: 'text', value: '' },
  ],
  html: (d, tok) => `<table role="presentation" cellpadding="0" cellspacing="0" style="font-family:${q(tok.type.family).text};font-size:13px;line-height:1.5;color:${tok.color.ink}">
<tr><td style="padding:0 0 6px;font-family:${q(tok.type.family).display};font-size:22px">${esc(d.name)}</td></tr>
<tr><td style="color:${tok.color['ink-muted']}">${esc(d.role)}, LikeBirds${d.phone ? ` · ${esc(d.phone)}` : ''}</td></tr>
<tr><td style="padding-top:6px">${esc(REAL.place)} · <a href="https://likebirds.be" style="color:${tok.color.accent}">likebirds.be</a></td></tr></table>`,
};

export const EMAILS: EmailTemplate[] = [tryOut, nextDay, talkInvite, signature];
