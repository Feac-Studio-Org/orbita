import { after, NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { sincronizarCron, type CuentaCron } from '@/lib/bandeja/sync';
import { bandejaConfigurada } from '@/lib/bandeja/cifrado';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** pg_cron llama aquí cada 15 minutos (supabase/bandeja-cron.sql). Responde de una vez y revisa las cuentas después. */
export async function POST(request: NextRequest) {
  const clave = request.headers.get('x-cron-clave');
  if (!clave || !bandejaConfigurada()) return NextResponse.json({ ok: false }, { status: 401 });
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.rpc('bandeja_cron_cuentas', { p_clave: clave });
  if (error) return NextResponse.json({ ok: false }, { status: 401 });
  const cuentas = (data ?? []) as CuentaCron[];
  after(async () => {
    const r = await sincronizarCron(supabase, clave, cuentas);
    console.log('[bandeja-cron]', JSON.stringify(r));
  });
  return NextResponse.json({ ok: true, cuentas: cuentas.length }, { status: 202 });
}
