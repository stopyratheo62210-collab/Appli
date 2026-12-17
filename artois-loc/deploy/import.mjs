// Copie les données exportées de l'appli actuelle vers Supabase (une seule fois, au moment du transfert).
// Usage : SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node import.mjs export.json [dossier-photos]
//   export.json = { "parc": { "<id>": {...} }, "locations": {...}, ... }
//   dossier-photos = fichiers nommés exactement comme leur identifiant /_blob/<id>
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const URL_ = process.env.SUPABASE_URL?.replace(/\/$/, ''), KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_ || !KEY) { console.error('SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY requis'); process.exit(1); }
const [file, photos] = process.argv.slice(2);
const H = { apikey: KEY, Authorization: 'Bearer ' + KEY };
const data = JSON.parse(readFileSync(file, 'utf8'));

let n = 0;
for (const [col, docs] of Object.entries(data)) {
  const rows = Object.entries(docs).map(([id, d]) => ({ col, id, data: d }));
  for (let i = 0; i < rows.length; i += 200) {
    const r = await fetch(URL_ + '/rest/v1/docs?on_conflict=col,id', {
      method: 'POST', headers: { ...H, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify(rows.slice(i, i + 200)),
    });
    if (!r.ok) throw new Error(col + ' : ' + r.status + ' ' + await r.text());
    n += Math.min(200, rows.length - i);
  }
  console.log(col + ' : ' + rows.length + ' document(s)');
}
console.log('Total : ' + n + ' document(s)');

if (photos && existsSync(photos)) {
  let p = 0;
  for (const f of readdirSync(photos)) {
    const body = readFileSync(join(photos, f));
    const type = /\.png$/i.test(f) ? 'image/png' : /\.webp$/i.test(f) ? 'image/webp' : 'image/jpeg';
    const r = await fetch(URL_ + '/storage/v1/object/photos/' + encodeURIComponent(f), {
      method: 'POST', headers: { ...H, 'Content-Type': type, 'x-upsert': 'true' }, body,
    });
    if (!r.ok) console.error('Photo ' + f + ' : ' + r.status + ' ' + await r.text()); else p++;
  }
  console.log('Photos : ' + p);
}
