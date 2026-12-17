// Connection test for the two bird sound libraries. Run: node --env-file=.env scripts/sound-test.mjs
// One search per library, keep only licences allowed for commercial use (CC0 / public domain / CC BY),
// download one preview of each into sound-test/. Keys are never printed.
import { mkdir, writeFile } from 'node:fs/promises';

const OUT = 'sound-test';
const ALLOWED = (lic = '') => /publicdomain|\/zero\/|licenses\/by\/|^Attribution$|Creative Commons 0/i.test(lic);
await mkdir(OUT, { recursive: true });

async function get(url, opts = {}) {
  const res = await fetch(url, opts);
  if (!res.ok) {
    const body = (await res.text()).slice(0, 300);
    throw new Error(`HTTP ${res.status} ${res.statusText}: ${body}`);
  }
  return res;
}
async function save(url, name, opts) {
  const buf = Buffer.from(await (await get(url, opts)).arrayBuffer());
  await writeFile(`${OUT}/${name}`, buf);
  return `${OUT}/${name} (${Math.round(buf.length / 1024)} KB)`;
}

async function freesound() {
  const key = process.env.FREESOUND_API_KEY;
  if (!key) return 'skipped: FREESOUND_API_KEY is empty in .env';
  const p = new URLSearchParams({
    query: 'blackbird song',
    filter: 'license:"Creative Commons 0" duration:[0.3 TO 20]',
    fields: 'id,name,username,license,duration,url,previews',
    page_size: '5',
  });
  const headers = { Authorization: `Token ${key}` };
  const data = await (await get(`https://freesound.org/apiv2/search/text/?${p}`, { headers })).json();
  const s = data.results.find((r) => ALLOWED(r.license));
  if (!s) return `connected, ${data.count} results, none with an allowed licence on page 1`;
  const file = await save(s.previews['preview-hq-mp3'], `freesound-${s.id}.mp3`, { headers });
  return [`connected: ${data.count} CC0 results for "blackbird song"`,
    `first: "${s.name}" by ${s.username}, ${s.duration.toFixed(1)} s, ${s.license}`,
    `page: ${s.url}`, `saved: ${file}`].join('\n  ');
}

async function xenocanto() {
  const key = process.env.XENO_CANTO_API_KEY;
  if (!key) return 'skipped: XENO_CANTO_API_KEY is empty in .env';
  let seen = 0, total = 0, hit;
  for (const query of ['gen:Turdus sp:merula cnt:Belgium', 'gen:Turdus sp:merula cnt:Netherlands', 'gen:Turdus sp:merula']) {
    for (let page = 1; page <= 3 && !hit; page++) {
      const p = new URLSearchParams({ query, key, page: String(page) });
      const data = await (await get(`https://xeno-canto.org/api/3/recordings?${p}`)).json();
      if (page === 1) total = Number(data.numRecordings);
      seen += data.recordings.length;
      hit = data.recordings.find((r) => ALLOWED(r.lic));
      if (hit) hit.query = query;
      if (page >= Number(data.numPages)) break;
    }
    if (hit) break;
  }
  if (!hit) return `connected, checked ${seen} blackbird recordings, none CC BY or public domain`;
  const url = hit.file.startsWith('//') ? `https:${hit.file}` : hit.file;
  const file = await save(url, `xc-${hit.id}.mp3`);
  return [`connected: ${total} recordings for "${hit.query}", checked ${seen} for an allowed licence`,
    `first allowed: XC${hit.id} by ${hit.rec}, ${hit.cnt}, ${hit.length}, type "${hit.type}", quality ${hit.q}`,
    `licence: https:${hit.lic}`, `page: https://xeno-canto.org/${hit.id}`, `saved: ${file}`].join('\n  ');
}

for (const [name, fn] of [['Freesound', freesound], ['xeno-canto', xenocanto]]) {
  try { console.log(`${name}: ${await fn()}`); }
  catch (e) { console.log(`${name}: FAILED ${String(e.message).replaceAll(process.env.XENO_CANTO_API_KEY || '\0', '***')}`); }
}
