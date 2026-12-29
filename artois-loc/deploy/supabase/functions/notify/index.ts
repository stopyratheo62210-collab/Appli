// Prévient artoislocation@gmail.com à chaque réservation ou rétractation faite sur le site (une seule fois par demande),
// envoie au client sa confirmation de réservation ou l'accusé de réception de sa rétractation,
// et enregistre la preuve d'acceptation des CGL (version + horodatage serveur).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, json, esc, resend, FROM } from '../_shared/mail.ts';

const TO = Deno.env.get('NOTIFY_TO') ?? 'artoislocation@gmail.com';
const SITE = (Deno.env.get('SITE_URL') ?? 'https://www.artoisloc.fr').replace(/\/$/, '');
const fr = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.split('-').reverse().join('/') : '—');
const eur = (n: unknown) => (typeof n === 'number' && isFinite(n) ? n.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' €' : '');
const okMail = (m: unknown) => typeof m === 'string' && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(m) && m.length <= 100;
const nowFr = () => new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris' });

type Row = [string, unknown];
const table = (rows: Row[]) => '<table cellpadding="6" style="border-collapse:collapse">' +
  rows.filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
    .map(([k, v]) => '<tr><td style="color:#555;vertical-align:top">' + esc(k) + '</td><td><b>' + esc(v) + '</b></td></tr>').join('') + '</table>';
const text = (rows: Row[]) => rows.filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '').map(([k, v]) => k + ' : ' + v).join('\n');
const wrap = (title: string, body: string) => '<div style="font-family:Arial,sans-serif;font-size:15px;color:#17171a;max-width:620px">' +
  '<h2 style="margin:0 0 12px;color:#fe6901">' + esc(title) + '</h2>' + body +
  '<p style="color:#777;font-size:13px;margin-top:24px;border-top:1px solid #eee;padding-top:10px">Artois Loc · ' + esc(TO) + ' · <a href="' + SITE + '">' + SITE.replace('https://', '') + '</a></p></div>';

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
      const email = okMail(r.email) ? String(r.email) : undefined;
      const retract = r.kind === 'retractation';
      const ref = retract ? String(r.ref ?? '').slice(0, 20) : String(r.ref ?? String(r.id).slice(-6)).toUpperCase().slice(0, 12);
      try {
        if (retract) {
          const rows: Row[] = [['Client', r.nom], ['E-mail', r.email], ['Téléphone', r.tel], ['Réservation n°', ref], ['Date de la réservation', r.dRes ? fr(r.dRes) : ''], ['Précisions', r.msg], ['Reçue le', nowFr()]];
          await resend({ from: FROM(), to: [TO], subject: 'Rétractation reçue · ' + String(r.nom ?? '').slice(0, 60) + (ref ? ' · ' + ref : ''),
            text: 'Un client a exercé son droit de rétractation sur le site.\n\n' + text(rows), html: wrap('Rétractation reçue', table(rows)), ...(email ? { reply_to: email } : {}) });
          if (email) {
            const rows2: Row[] = [['Nom', r.nom], ['Réservation n°', ref], ['Date de la réservation', r.dRes ? fr(r.dRes) : ''], ['Rétractation reçue le', nowFr()]];
            await resend({ from: FROM(), to: [email], reply_to: TO, subject: 'Accusé de réception de votre rétractation · Artois Loc',
              text: 'Bonjour,\n\nNous accusons réception de votre rétractation.\n\n' + text(rows2) + '\n\nToute somme éventuellement versée vous sera remboursée au plus tard 14 jours après cette date, selon nos conditions générales de location (article 18).\n\nArtois Loc',
              html: wrap('Accusé de réception de votre rétractation', '<p>Bonjour,</p><p>Nous accusons réception de votre rétractation.</p>' + table(rows2) +
                '<p>Toute somme éventuellement versée vous sera remboursée au plus tard 14 jours après cette date, selon nos <a href="' + SITE + '/#espace-client/cgl">conditions générales de location</a> (article 18).</p>') });
          }
        } else {
          const items = (Array.isArray(r.items) && r.items.length ? r.items : [r.item]).filter(Boolean).map((i: any) => String(i.nom ?? '')).join(', ');
          const cgl = r.cgl && typeof r.cgl === 'object' ? 'version ' + String(r.cgl.v ?? '') + ' (du ' + fr(String(r.cgl.d ?? '')) + '), acceptées le ' + nowFr() : 'non renseigné';
          // Preuve d'acceptation, horodatée par le serveur
          await admin.from('acceptations').insert({ req_id: key, uid, kind: 'reservation', cgl_version: r.cgl?.v ?? null, cgl_date: r.cgl?.d ?? null, client_at: r.cgl?.at ?? null, qualite: r.qual ?? null, anticipation: !!r.anticipation });
          const rows: Row[] = [
            ['Réservation n°', ref], ['Client', r.nom], ['Qualité', r.qual], ['Société', r.societe], ['SIRET', r.siret], ['Téléphone', r.tel], ['E-mail', r.email],
            ['Matériel', items || '—'], ['Du', fr(r.d)], ['Au', fr(r.r)], ['Durée', r.nj ? r.nj + ' jour' + (r.nj > 1 ? 's' : '') : ''],
            ['Retrait / livraison', r.mode], ['Adresse', r.adresse],
            ['Frais de livraison', r.livFrais != null ? r.livFrais + ' €' + (r.livKm ? ' (≈ ' + r.livKm + ' km)' : '') : ''],
            ['Prix total', eur(r.tot) + (r.dev ? ' + devis' : '')], ['Dépôt de garantie', eur(r.cau)],
            ['Paiement prévu', r.paiement], ['Message', r.msg], ['Calendrier bloqué', r.resa ? 'oui' : 'non'],
            ['CGL', cgl], ['Début avant fin du délai de rétractation demandé', r.anticipation ? 'oui (demande expresse)' : ''],
          ];
          await resend({ from: FROM(), to: [TO], subject: 'Nouvelle réservation · ' + String(r.nom ?? '').slice(0, 60) + ' · ' + fr(r.d),
            text: 'Nouvelle réservation sur le site\n\n' + text(rows) + '\n\nÀ retrouver dans Artois Loc > Gestion > Demandes.',
            html: wrap('Nouvelle réservation sur le site', table(rows) + '<p style="color:#555">À retrouver dans Artois Loc &gt; Gestion &gt; Demandes.</p>'), ...(email ? { reply_to: email } : {}) });
          if (email && r.resa) {
            const rc: Row[] = [['Réservation n°', ref], ['Matériel', items], ['Du', fr(r.d)], ['Au', fr(r.r)], ['Durée', r.nj ? r.nj + ' jour' + (r.nj > 1 ? 's' : '') : ''],
              ['Récupération', r.mode === 'Livraison' ? 'Livraison : ' + String(r.adresse ?? '') : 'Retrait au dépôt'],
              ['Frais de livraison', r.livFrais != null ? (r.livFrais ? r.livFrais + ' €' : 'sur devis') : ''],
              ['Prix total', eur(r.tot) + (r.dev ? ' + devis' : '')], ['Dépôt de garantie', eur(r.cau) ? eur(r.cau) + ' (remis au retrait, rendu au retour)' : ''],
              ['Paiement', 'au retrait ou à la livraison' + (r.paiement ? ' (' + r.paiement + ')' : '')], ['Conditions générales acceptées', cgl]];
            const part = r.qual !== 'Professionnel';
            const retr = part ? '<p><b>Droit de rétractation :</b> en tant que particulier, vous pouvez vous rétracter pendant 14 jours à compter de votre réservation : <a href="' + SITE + '/#espace-client/retractation">se rétracter du contrat ici</a>.' +
              (r.anticipation ? ' Vous avez demandé que la location commence avant la fin de ce délai : en cas de rétractation après le début de la location, la part correspondant à la période écoulée restera due, et le droit de rétractation ne pourra plus être exercé une fois la location entièrement exécutée.' : '') + '</p>' : '';
            await resend({ from: FROM(), to: [email], reply_to: TO, subject: 'Confirmation de votre réservation Artois Loc n° ' + ref,
              text: 'Bonjour ' + String(r.nom ?? '') + ',\n\nVotre réservation est confirmée.\n\n' + text(rc) +
                '\n\nÀ apporter : une pièce d\'identité' + (part ? '' : ' et un extrait Kbis ou RNE') + ', le règlement et le dépôt de garantie.' + (r.mode === 'Livraison' ? '' : '\nRetrait possible la veille à partir de 17 h, sans supplément, pour les locations qui commencent du mardi au vendredi, si le matériel est disponible.') + '\nConditions générales de location : ' + SITE + '/#espace-client/cgl' +
                (part ? '\nDroit de rétractation (14 jours) : ' + SITE + '/#espace-client/retractation' : '') + '\n\nArtois Loc',
              html: wrap('Votre réservation est confirmée', '<p>Bonjour ' + esc(r.nom) + ',</p><p>Merci pour votre réservation. En voici le récapitulatif :</p>' + table(rc) +
                '<p><b>À apporter :</b> une pièce d\'identité' + (part ? '' : ' et un extrait Kbis ou RNE') + ', le règlement et le dépôt de garantie.</p>' + (r.mode === 'Livraison' ? '' : '<p>Retrait possible la veille à partir de 17 h, sans supplément, pour les locations qui commencent du mardi au vendredi, si le matériel est disponible.</p>') + retr +
                '<p>Documents : <a href="' + SITE + '/#espace-client/cgl">conditions générales de location</a> · <a href="' + SITE + '/#espace-client/annulation">politique d\'annulation</a> · <a href="' + SITE + '/#espace-client/confidentialite">confidentialité</a>.</p>') });
          }
        }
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
