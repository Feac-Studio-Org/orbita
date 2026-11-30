import type { NextRequest } from 'next/server';
import { CORS, json, resourceMetadata } from '@/lib/oauth';
import { origenPublico } from '@/lib/origen';

export const GET = (r: NextRequest) => json(resourceMetadata(origenPublico(r.headers, r.nextUrl.origin)));
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
