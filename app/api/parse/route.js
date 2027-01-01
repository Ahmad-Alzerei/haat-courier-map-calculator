import { NextResponse } from 'next/server';
import { parseMapLink, ParseError } from '../../../lib/linkParser.js';
import { isShortlink, resolveShortlink } from '../../../lib/shortlink.js';

// GET /api/parse?url=<map link>
// Resolves shortlinks server-side (redirect-follow, since browsers can't
// read cross-origin redirect targets), then parses out a {lat, lng} point.
export async function GET(request) {
  const rawUrl = request.nextUrl.searchParams.get('url');
  if (!rawUrl || typeof rawUrl !== 'string') {
    return NextResponse.json({ error: 'Missing "url" query parameter.' }, { status: 400 });
  }

  const targetUrl = rawUrl.trim();
  try {
    // eslint-disable-next-line no-new
    new URL(targetUrl);
  } catch {
    return NextResponse.json({ error: 'That does not look like a valid URL.' }, { status: 400 });
  }

  try {
    const resolvedUrl = isShortlink(targetUrl) ? await resolveShortlink(targetUrl) : targetUrl;
    const { provider, point, kind } = parseMapLink(resolvedUrl);
    return NextResponse.json({ provider, point, kind: kind || null, resolvedUrl });
  } catch (err) {
    if (err instanceof ParseError) {
      return NextResponse.json({ error: err.message }, { status: 422 });
    }
    console.error('Failed to resolve/parse link:', err);
    return NextResponse.json(
      { error: 'Could not resolve or parse that link. Double-check it is a valid map link.' },
      { status: 502 },
    );
  }
}
