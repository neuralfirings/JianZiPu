// Supabase Edge Function: send an update email from the Builder's Review › Feedback (FeedbackMail.svelte, Send now)
// through Resend. Only for the Builder's admins (profiles.role = 'admin', read with the caller's sign-in), and only to
// the person who sent the messages it's about (check.ts). Replies go to the From address. Setup: README.md here.
import { checkRecipient, parseUpdate, resendBody } from './check.ts';

const env = (k: string, fallback = '') => Deno.env.get(k) ?? fallback;
const SUPABASE_URL = env('SUPABASE_URL');
const SERVICE_KEY = env('SUPABASE_SERVICE_ROLE_KEY');   // provided to every Edge Function
const service = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` };
// the Builder calls it from its own address (online, a preview, or one on your computer): the sign-in is what counts
const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const answer = (body: unknown, status = 200) => Response.json(body, { status, headers });

/** The signed-in caller's id, if they are an admin. */
async function admin(auth: string | null): Promise<string | null> {
  if (!auth?.startsWith('Bearer ')) return null;
  const u = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: auth } });
  if (!u.ok) return null;
  const { id } = await u.json() as { id?: string };
  if (!id) return null;
  const p = await fetch(`${SUPABASE_URL}/rest/v1/profiles?select=role&id=eq.${encodeURIComponent(id)}`, { headers: service });
  if (!p.ok) throw new Error(`profiles: HTTP ${p.status}`);
  return (await p.json() as { role: string }[])[0]?.role === 'admin' ? id : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return answer({ error: 'Send it with POST.' }, 405);
  try {
    if (!await admin(req.headers.get('Authorization'))) return answer({ error: 'Only the Builder\'s admins can send updates: sign in as one.' }, 403);
    let body: unknown;
    try { body = await req.json(); } catch { return answer({ error: "The email didn't arrive whole. Try again." }, 400); }
    const p = parseUpdate(body);
    if (!p.ok) return answer({ error: p.error }, 400);
    const u = p.update;
    const r = await fetch(`${SUPABASE_URL}/rest/v1/feedback?select=id,email&id=in.(${u.ids.join(',')})`, { headers: service });
    if (!r.ok) throw new Error(`feedback: HTTP ${r.status}`);
    const wrong = checkRecipient(u, await r.json());
    if (wrong) return answer({ error: wrong }, 400);
    const sent = await fetch(env('RESEND_URL', 'https://api.resend.com/emails'), {   // RESEND_URL: a stand-in, for testing
      method: 'POST',
      headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(resendBody(u)),
    });
    const out = await sent.json().catch(() => ({})) as { id?: string; message?: string };
    if (!sent.ok) return answer({ error: `Resend refused it: ${out.message ?? `HTTP ${sent.status}`}` }, 502);
    return answer({ id: out.id ?? null });
  } catch (e) {
    console.error(e);
    return answer({ error: `Something went wrong on the server: ${(e as Error).message}` }, 500);
  }
});
