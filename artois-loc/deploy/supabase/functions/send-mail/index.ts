// Envoi du bon de sortie / récapitulatif de retour au client (réservé au compte gestion)
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, json, resend, FROM } from '../_shared/mail.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const auth = req.headers.get('Authorization') ?? '';
    const asUser = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: auth } },
    });
    const { data: ok } = await asUser.rpc('is_admin');
    if (ok !== true) return json({ error: 'forbidden' }, 403);

    const a = await req.json();
    const to = (Array.isArray(a.to) ? a.to : [a.to]).filter((x: unknown) => typeof x === 'string').slice(0, 5);
    if (!to.length || typeof a.subject !== 'string') return json({ error: 'bad request' }, 400);
    const attachments = (Array.isArray(a.attachments) ? a.attachments : []).slice(0, 20).map((x: any, i: number) => ({
      filename: String(x.filename ?? 'piece-' + i),
      content: String(x.content ?? ''),
      content_type: x.mimeType,
      ...(x.inline ? { content_id: 'att' + i } : {}), // le HTML utilise cid:att0, cid:att1…
    }));
    const r = await resend({
      from: FROM(), to, subject: a.subject.slice(0, 200), text: a.body, html: a.htmlBody,
      reply_to: Deno.env.get('REPLY_TO') ?? 'artoislocation@gmail.com',
      ...(attachments.length ? { attachments } : {}),
    });
    return json({ id: r.id });
  } catch (e) {
    console.error(e);
    return json({ error: 'server' }, 500);
  }
});
