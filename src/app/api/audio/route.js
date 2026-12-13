import { NextResponse } from 'next/server';
import https from 'node:https';

/**
 * Streams a URL over plain node:https pinned to IPv4.
 *
 * Next patches global fetch with its own DNS handling, which stalls on hosts that
 * advertise a broken IPv6 record (ccMixter does). Returns { status, headers, stream }.
 */
function openIPv4(url, headers) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { family: 4, timeout: 20000, headers: { ...headers, 'accept-encoding': 'identity' } },
      (res) => {
        // Follow a redirect once if the host sends us elsewhere.
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          const next = new URL(res.headers.location, url).toString();
          openIPv4(next, headers).then(resolve, reject);
          return;
        }
        resolve({ status: res.statusCode, headers: res.headers, stream: res });
      }
    );
    req.on('timeout', () => req.destroy(new Error('upstream timeout')));
    req.on('error', reject);
  });
}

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
  const headers = {
    // ccMixter serves files only to browser-like clients that look like they came
    // from its own pages: without the Referer it answers 403.
    'user-agent':
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    ...(range ? { range } : {}),
  };
  if (new URL(target).hostname.endsWith('ccmixter.org')) {
    headers.referer = 'https://ccmixter.org/';
  }

  const isCcmixter = new URL(target).hostname.endsWith('ccmixter.org');

  let upstream;
  let body;
  try {
    if (isCcmixter) {
      const res = await openIPv4(target, headers);
      if (res.status !== 200 && res.status !== 206) {
        res.stream.resume();
        return NextResponse.json({ ok: false, error: `Upstream ${res.status}` }, { status: 502 });
      }
      upstream = { status: res.status, headers: new Headers(), body: null };
      for (const h of ['content-type', 'content-length', 'content-range']) {
        const v = res.headers[h];
        if (v) upstream.headers.set(h, Array.isArray(v) ? v[0] : v);
      }
      body = res.stream;
    } else {
      upstream = await fetch(target, { headers, cache: 'no-store', redirect: 'follow' });
      if (!upstream.ok && upstream.status !== 206) {
        return NextResponse.json(
          { ok: false, error: `Upstream ${upstream.status}` },
          { status: 502 }
        );
      }
      body = upstream.body;
    }
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: `Upstream unreachable: ${err.message}` },
      { status: 502 }
    );
  }

  const outHeaders = new Headers();
  outHeaders.set('content-type', upstream.headers.get('content-type') || 'audio/mpeg');
  outHeaders.set('accept-ranges', 'bytes');
  outHeaders.set('cache-control', 'public, max-age=86400');
  // This is what makes the <audio> element accept it cross-origin.
  outHeaders.set('access-control-allow-origin', '*');
  for (const h of ['content-length', 'content-range']) {
    const v = upstream.headers.get(h);
    if (v) outHeaders.set(h, v);
  }

  // Wrap the node stream so the Response can stream it without buffering the file.
  const webStream = isCcmixter
    ? new ReadableStream({
        start(controller) {
          body.on('data', (chunk) => controller.enqueue(new Uint8Array(chunk)));
          body.on('end', () => controller.close());
          body.on('error', (err) => controller.error(err));
        },
        cancel() {
          body.destroy();
        },
      })
    : body;

  return new Response(webStream, { status: upstream.status, headers: outHeaders });
}
