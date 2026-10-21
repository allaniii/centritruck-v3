import { createClient } from 'npm:@supabase/supabase-js@2.118.0';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function cors(req: Request) {
  const origin = req.headers.get('origin');
  const allowed = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (origin && !allowed.includes(origin)) throw new HttpError(403, 'Origin not allowed');
  return {
    ...(origin ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
    'Content-Type': 'application/json',
  };
}

function key(kind: 'PUBLISHABLE' | 'SECRET') {
  // Modern platform-provided JSON maps; explicit secrets support older hosted projects.
  const keys = JSON.parse(Deno.env.get(`SUPABASE_${kind}_KEYS`) || '{}');
  const value = keys.default || Deno.env.get(`APP_${kind}_KEY`);
  if (!value) throw new HttpError(503, 'Backend keys have not been configured');
  return value;
}

export async function authenticate(req: Request, adminOnly = false) {
  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) throw new HttpError(401, 'Authentication required');
  const url = Deno.env.get('SUPABASE_URL')!;
  const client = createClient(url, key('PUBLISHABLE'), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const {
    data: { user },
    error,
  } = await client.auth.getUser(token);
  if (error || !user) throw new HttpError(401, 'Authentication required');
  const { data: profile } = await client
    .from('profiles')
    .select('id, role, active')
    .eq('id', user.id)
    .single();
  if (!profile?.active || (adminOnly && profile.role !== 'admin'))
    throw new HttpError(403, 'Access denied');
  return {
    user,
    client,
    admin: () =>
      createClient(url, key('SECRET'), {
        auth: { persistSession: false, autoRefreshToken: false },
      }),
  };
}

export function handler(run: (req: Request) => Promise<unknown>) {
  return async (req: Request) => {
    let headers: Record<string, string> = { 'Content-Type': 'application/json' };
    try {
      headers = cors(req);
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
      if (req.method !== 'POST') throw new HttpError(405, 'POST required');
      if (Number(req.headers.get('content-length') || 0) > 16384)
        throw new HttpError(413, 'Request too large');
      return new Response(JSON.stringify(await run(req)), { headers });
    } catch (error) {
      // Do not log credentials, passwords, tokens, upstream bodies or personal data.
      const status = error instanceof HttpError ? error.status : 500;
      const message =
        error instanceof HttpError
          ? error.message
          : 'Request failed. Please retry or contact your administrator.';
      return new Response(JSON.stringify({ error: message }), { status, headers });
    }
  };
}

export async function body(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > 16384) throw new HttpError(413, 'Request too large');
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Invalid JSON');
  }
}
