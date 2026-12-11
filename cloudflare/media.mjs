const release = 'https://github.com/plutonoc633-lgtm/plutonoc-astronomy/releases/download/site-media-v1/';
const files = new Map([
  ['star-dream', 'star-dream.mp4'],
  ['tianjian-promo', 'tianjian-promo.mp4']
]);

export async function serveVideo(request, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const file = files.get(url.searchParams.get('id'));
  if (!file) return new Response(null, { status: 404 });
  const range = request.headers.get('Range');
  if (range && !/^bytes=(?:\d{1,12}-\d{0,12}|-\d{1,12})$/.test(range)) {
    return new Response(null, { status: 416 });
  }
  const fetchOptions = {
    method: request.method,
    redirect: 'manual',
    headers: range ? { Range: range } : {}
  };
  try {
    const redirect = await fetch(release + file, fetchOptions);
    const location = redirect.headers.get('Location');
    await redirect.body?.cancel();
    if (redirect.status !== 302 || !location) return new Response(null, { status: 502 });
    const asset = new URL(location);
    if (asset.protocol !== 'https:' || asset.hostname !== 'release-assets.githubusercontent.com'
        || asset.username || asset.password || asset.port) {
      return new Response(null, { status: 502 });
    }
    const upstream = await fetch(asset, fetchOptions);
    const accepted = range ? [206, 416] : [200];
    if (!accepted.includes(upstream.status)) {
      await upstream.body?.cancel();
      return new Response(null, { status: 502 });
    }
    const headers = new Headers({
      'Cache-Control': 'public, max-age=300',
      'Content-Type': 'video/mp4',
      'X-Content-Type-Options': 'nosniff'
    });
    for (const name of ['Accept-Ranges', 'Content-Length', 'Content-Range', 'ETag', 'Last-Modified']) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    return new Response(null, { status: 502 });
  }
}
