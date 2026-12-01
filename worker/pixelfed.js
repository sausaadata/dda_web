// /feeds/pixelfed.json — the newest photos of DDA's Pixelfed account, for the Gallery page.
// Read from Pixelfed's public Atom feed and kept in Cloudflare's cache for 30 minutes.
const FEED = "https://pixelfed.social/users/dirtydealaudio.atom";

const unescape = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, "&");

export async function pixelfed(request, ctx) {
  const cache = caches.default;
  const key = new Request(new URL("/feeds/pixelfed.json", request.url).href);
  const hit = await cache.match(key);
  if (hit) return hit;

  let posts = [];
  try {
    const res = await fetch(FEED, { headers: { "user-agent": "dda.lv gallery", accept: "application/atom+xml" } });
    if (!res.ok) throw new Error("feed " + res.status);
    const xml = await res.text();
    for (const entry of xml.split(/<entry\b/).slice(1)) {
      const link = (entry.match(/<link[^>]*rel="alternate"[^>]*href="([^"]+)"/) || entry.match(/<link[^>]*href="([^"]+)"/) || entry.match(/<id>([^<]+)<\/id>/) || [])[1] || "";
      const date = (entry.match(/<(?:published|updated)>([^<]+)</) || [])[1] || "";
      const body = unescape((entry.match(/<(?:content|summary)[^>]*>([\s\S]*?)<\/(?:content|summary)>/) || [])[1] || "").replace(/<!\[CDATA\[|\]\]>/g, "");
      const title = unescape((entry.match(/<title[^>]*>([\s\S]*?)<\/title>/) || [])[1] || "").replace(/<!\[CDATA\[|\]\]>/g, "");
      const text = unescape(body.replace(/<img[^>]*>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() || title.trim());
      // photos: media:content / media:thumbnail / enclosure links, or images in the post's HTML
      const urls = new Set();
      for (const m of entry.matchAll(/<(?:media:content|media:thumbnail|link[^>]*rel="enclosure")[^>]*(?:url|href)="([^"]+)"/g)) urls.add(unescape(m[1]));
      for (const m of body.matchAll(/<img[^>]*src="([^"]+)"/g)) urls.add(m[1]);
      const photos = [...urls].filter((u) => /^https:\/\//.test(u) && !/avatar/i.test(u));
      if (photos.length) posts.push({ link: unescape(link), date, text: text.slice(0, 300), photos });
    }
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, message: "Pixelfed could not be reached right now.", posts: [] }), { status: 502, headers: { "content-type": "application/json" } });
  }
  const out = new Response(JSON.stringify({ ok: true, profile: "https://pixelfed.social/dirtydealaudio", posts }), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=1800" },
  });
  ctx.waitUntil(cache.put(key, out.clone()));
  return out;
}
