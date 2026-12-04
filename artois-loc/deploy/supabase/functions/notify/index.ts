// Prévient artoislocation@gmail.com dès qu'un client réserve sur le site (une seule fois par réservation)
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, json, esc, resend, FROM } from '../_shared/mail.ts';

const TO = Deno.env.get('NOTIFY_TO') ?? 'artoislocation@gmail.com';
const fr = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.split('-').reverse().join('/') : '—');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const { uid } = await req.json();
    if (typeof uid !== 'string' || !/^[0-9a-f-]{36}$/.test(uid)) return json({ error: 'uid' }, 400);
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: doc } = await admin.from('docs').select('data').eq('col', 'demandes').eq('id', uid).maybeSingle();
    const reqs: any[] = (doc?.data?.reqs ?? []).slice(-5);
    if (!reqs.length) return json({ sent: 0 });
    const ids = reqs.map((r) => uid + ':' + String(r.id));
    const { data: done } = await admin.from('notified').select('req_id').in('req_id', ids);
    const seen = new Set((done ?? []).map((x: any) => x.req_id));
    let sent = 0;
    for (const r of reqs) {
      const key = uid + ':' + String(r.id);
      if (seen.has(key)) continue;
      // On réserve la ligne d'abord : si deux appels arrivent en même temps, un seul envoie
      const ins = await admin.from('notified').insert({ req_id: key });
      if (ins.error) continue;
      const items = (Array.isArray(r.items) && r.items.length ? r.items : [r.item]).filter(Boolean).map((i: any) => String(i.nom ?? '')).join(', ');
      const rows: [string, unknown][] = [
        ['Client', r.nom], ['Téléphone', r.tel], ['E-mail', r.email],
        ['Matériel', items || '—'], ['Du', fr(r.d)], ['Au', fr(r.r)],
        ['Retrait / livraison', r.mode], ['Adresse', r.adresse],
        ['Frais de livraison', r.livFrais != null ? r.livFrais + ' €' + (r.livKm ? ' (≈ ' + r.livKm + ' km)' : '') : ''],
        ['Paiement', r.paiement], ['Message', r.msg], ['Calendrier bloqué', r.resa ? 'oui' : 'non'],
      ];
      const shown = rows.filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '');
      const text = 'Nouvelle réservation sur le site\n\n' + shown.map(([k, v]) => k + ' : ' + v).join('\n') +
        '\n\nÀ retrouver dans Artois Loc > Gestion > Demandes.';
      const html = '<div style="font-family:Arial,sans-serif;font-size:15px"><h2 style="margin:0 0 12px">Nouvelle réservation sur le site</h2>' +
        '<table cellpadding="6" style="border-collapse:collapse">' +
        shown.map(([k, v]) => '<tr><td style="color:#555">' + esc(k) + '</td><td><b>' + esc(v) + '</b></td></tr>').join('') +
        '</table><p style="color:#555">À retrouver dans Artois Loc &gt; Gestion &gt; Demandes.</p></div>';
      const email = typeof r.email === 'string' && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(r.email) ? r.email : undefined;
      try {
        await resend({
          from: FROM(), to: [TO], subject: 'Nouvelle réservation · ' + String(r.nom ?? '').slice(0, 60) + ' · ' + fr(r.d),
          text, html, ...(email ? { reply_to: email } : {}),
        });
        sent++;
      } catch (e) {
        await admin.from('notified').delete().eq('req_id', key); // on réessaiera au prochain appel
        console.error(e);
      }
    }
    return json({ sent });
  } catch (e) {
    console.error(e);
    return json({ error: 'server' }, 500);
  }
});
