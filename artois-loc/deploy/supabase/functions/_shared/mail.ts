// Commun aux deux fonctions
export const cors = {
  'Access-Control-Allow-Origin': Deno.env.get('SITE_ORIGIN') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
export const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

// Envoi via Resend (https://resend.com). Clé dans les secrets Supabase : RESEND_API_KEY
export async function resend(mail: Record<string, unknown>) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + Deno.env.get('RESEND_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify(mail),
  });
  const t = await r.text();
  if (!r.ok) throw new Error('Resend ' + r.status + ' ' + t.slice(0, 300));
  return JSON.parse(t);
}
export const FROM = () => Deno.env.get('MAIL_FROM') ?? 'Artois Loc <reservations@artoisloc.fr>';
