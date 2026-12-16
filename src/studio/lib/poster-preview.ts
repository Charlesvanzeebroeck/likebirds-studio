/**
 * Builds the text for the hub's instant poster preview from the real content
 * collections, using the same placeholder rules as Tool 1.
 */
import { getCollection, getEntry } from 'astro:content';

const PH = '[placeholder]';
const isPh = (v?: string) => !v || v.trim().startsWith(PH);

export type PreviewPosterText = {
  format: string; title: string | null; summary: string; when: string; host: string;
  location: string; guests: string | null; trial: string;
};

function fmtDate(d?: string) {
  if (isPh(d)) return `${PH} date`;
  const dt = new Date(`${d}T12:00:00`);
  return Number.isNaN(+dt) ? d! : dt.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}
const fmtTime = (t?: string) => (isPh(t) ? `${PH} time` : t!);

export async function posterPreviewData(): Promise<{ text: PreviewPosterText }> {
  const programme = (await getCollection('programme')).sort((a, b) => a.data.order - b.data.order);
  const members = await getCollection('members');
  const trial = (await getEntry('copy', 'trial-day'))?.data.text ?? '[placeholder] trial-day';
  const s = programme[0]?.data ?? {
    format: 'Show & tell', title: 'Show & tell', summary: '[placeholder] summary', date: PH, time: PH, host: PH,
    location: 'Eskimofabriek, Ghent', openToExternals: true,
  };
  const host = isPh(s.host) ? `${PH} host` : members.find((m) => m.id === s.host)?.data.name ?? s.host;
  return {
    text: {
      format: s.format,
      title: s.title && s.title.trim() !== s.format.trim() ? s.title : null,
      summary: s.summary,
      when: `${fmtDate(s.date)} · ${fmtTime(s.time)}`,
      host: host!,
      location: s.location ?? `${PH} location`,
      guests: s.openToExternals ? '[placeholder] Guests welcome' : null,
      trial,
    },
  };
}
