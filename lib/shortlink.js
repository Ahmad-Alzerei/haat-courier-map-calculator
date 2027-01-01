// Shortened Google Maps links (maps.app.goo.gl, goo.gl/maps) carry no
// coordinates in the URL itself — the real URL only appears after following
// the HTTP redirect. Browsers can't read the final URL of a cross-origin
// redirect, so this has to happen server-side.

const SHORTLINK_HOSTS = new Set(['goo.gl', 'maps.app.goo.gl', 'app.goo.gl']);

export function isShortlink(rawUrl) {
  try {
    const host = new URL(rawUrl).hostname.replace(/^www\./, '').toLowerCase();
    return SHORTLINK_HOSTS.has(host);
  } catch {
    return false;
  }
}

export async function resolveShortlink(rawUrl) {
  const res = await fetch(rawUrl, { redirect: 'follow' });
  return res.url;
}
