import { NextResponse } from 'next/server';

/**
 * Streams third-party audio that refuses cross-origin requests.
 *
 * Some open-audio hosts (Jamendo's storage, notably) answer with
 * `Access-Control-Allow-Origin: <their own app>`, so an <audio> element on our
 * origin is blocked even though the file is Creative Commons and freely
 * downloadable. This route fetches the file server-side and re-serves it, passing
 * Range requests straight through so the room can still seek.
 *
 * Only a whitelist of hosts is allowed, so this cannot be used as an open proxy.
 */
export const dynamic = 'force-dynamic';

const ALLOWED_HOSTS = [
  'prod-1.storage.jamendo.com',
  'prod-2.storage.jamendo.com',
  'storage.jamendo.com',
  'cdn.freesound.org',
  'upload.wikimedia.org',
  'api.openverse.org',
  'ccmixter.org',
];

function isAllowed(u) {
  try {
    const url = new URL(u);
    if (url.protocol !== 'https:') return false;
    return ALLOWED_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const target = searchParams.get('u');

  if (!target || !isAllowed(target)) {
    return NextResponse.json({ ok: false, error: 'Host not allowed' }, { status: 400 });
  }

  const range = request.headers.get('range');
  const upstream = await fetch(target, {
    headers: {
      // ccMixter serves files only to browser-like clients.
      'user-agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      ...(range ? { range } : {}),
    },
    cache: 'no-store',
    redirect: 'follow',
  });

  if (!upstream.ok && upstream.status !== 206) {
    return NextResponse.json({ ok: false, error: `Upstream ${upstream.status}` }, { status: 502 });
  }

  const headers = new Headers();
  headers.set('content-type', upstream.headers.get('content-type') || 'audio/mpeg');
  headers.set('accept-ranges', 'bytes');
  headers.set('cache-control', 'public, max-age=86400');
  // This is what makes the <audio> element accept it cross-origin.
  headers.set('access-control-allow-origin', '*');
  for (const h of ['content-length', 'content-range']) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }

  return new Response(upstream.body, { status: upstream.status, headers });
}
