export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Tiny clock endpoint. Every client calibrates itself against this so that
 * "start playing at T" means the same instant on everyone's device, even when
 * their phones' clocks are off by minutes.
 */
export async function GET() {
  return new Response(JSON.stringify({ now: Date.now() }), {
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store, max-age=0',
    },
  });
}
