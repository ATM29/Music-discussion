/**
 * Serves a cut-down YouTube embed.
 *
 * The stock embed is heavy: the full watch shell, recommendations, tracking and a
 * video rendition. This route fetches it once, strips the parts we never use, and —
 * importantly — asks the player to start at the smallest rendition (see
 * YouTubeSync's setPlaybackQuality) so a listening session costs a fraction of the
 * bytes a normal video does.
 *
 * Requests are forced IPv4 and given a browser UA because YouTube blocks
 * datacenter clients otherwise.
 */
import { NextResponse } from 'next/server';
import https from 'node:https';

export const dynamic = 'force-dynamic';

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function fetchText(url) {
  return new Promise((resolve) => {
    const req = https.get(
      url,
      {
        family: 4,
        timeout: 9000,
        maxHeaderSize: 131072,
        headers: { 'user-agent': UA, 'accept-language': 'en-US,en;q=0.9', 'accept-encoding': 'identity' },
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c) => {
          body += c;
        });
        res.on('end', () => resolve({ status: res.statusCode, body }));
      }
    );
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve({ status: 0, body: '' }));
  });
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const videoId = (searchParams.get('videoId') || '').replace(/[^A-Za-z0-9_-]/g, '');
  const origin = searchParams.get('origin') || '';
  // Snippet window: YouTube's embed honours start/end and will not buffer past
  // `end`, so a 2-minute discussion snippet downloads 2 minutes of media, not
  // the whole video. vq=tiny floors the rendition at 144p from the first frame.
  const start = Math.max(0, parseInt(searchParams.get('start') || '0', 10) || 0);
  const end = Math.max(0, parseInt(searchParams.get('end') || '0', 10) || 0);

  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    return new NextResponse('bad video id', { status: 400 });
  }

  // Your own origin is required by YouTube's embed when the referer is stripped.
  const embedUrl =
    `https://www.youtube.com/embed/${videoId}` +
    '?enablejsapi=1&controls=0&rel=0&modestbranding=1&playsinline=1&vq=tiny' +
    (start ? `&start=${start}` : '') +
    (end > start ? `&end=${end}` : '') +
    (origin ? `&origin=${encodeURIComponent(origin)}` : '');

  const upstream = await fetchText(embedUrl);

  // If YouTube refused us, hand the browser the direct embed rather than a blank box.
  if (upstream.status !== 200 || !upstream.body) {
    return NextResponse.redirect(embedUrl, 307);
  }

  let html = upstream.body;

  // Drop the parts that cost bandwidth and never render in our hidden frame.
  html = html
    .replace(/<script[^>]*src="[^"]*doubleclick[^"]*"[^>]*><\/script>/gi, '')
    .replace(/<script[^>]*src="[^"]*googleads[^"]*"[^>]*><\/script>/gi, '')
    .replace(/<link[^>]*rel="preload"[^>]*as="image"[^>]*>/gi, '');

  // Let the parent frame drive it and keep it out of frame-src trouble.
  html = html.replace('<head>', `<head><base href="https://www.youtube.com/">`);

  return new NextResponse(html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=300',
      'access-control-allow-origin': '*',
    },
  });
}
