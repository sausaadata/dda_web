// dda-web Worker: the website's own files (built by Eleventy into _site/) come from static assets;
// the music site (Faircamp build in the R2 bucket "dda-records", folder "site/") is served at /records/app/;
// the mailing list (worker/newsletter.js) answers at /newsletter/.
import { newsletter } from "./newsletter.js";
import { pixelfed } from "./pixelfed.js";
import { api } from "./leads.js";
import { shop } from "./shop.js";
import { bookings } from "./bookings.js";

const APP = "/records/app/";

async function fromR2(request, env, url) {
  if (!["GET", "HEAD"].includes(request.method)) return new Response("Method not allowed", { status: 405 });
  let path = decodeURIComponent(url.pathname.slice(APP.length));
  if (path === "" || path.endsWith("/")) path += "index.html";
  else if (!/\.[a-z0-9]+$/i.test(path.split("/").pop())) return Response.redirect(url.origin + url.pathname + "/" + url.search, 301);
  const key = "site/" + path;
  const range = request.headers.get("range");
  const obj = await env.RECORDS.get(key, { range: request.headers, onlyIf: request.headers });
  if (!obj) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain" } });
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set("etag", obj.httpEtag);
  headers.set("accept-ranges", "bytes");
  headers.set("cache-control", key.endsWith(".html") ? "public, max-age=300" : "public, max-age=604800");
  if (!("body" in obj)) return new Response(null, { status: 304, headers });
  if (range && obj.range) {
    const { offset = 0, length } = obj.range;
    headers.set("content-range", `bytes ${offset}-${offset + length - 1}/${obj.size}`);
    headers.set("content-length", String(length));
    return new Response(request.method === "HEAD" ? null : obj.body, { status: 206, headers });
  }
  headers.set("content-length", String(obj.size));
  return new Response(request.method === "HEAD" ? null : obj.body, { headers });
}

// /records/<album>/ — the Records page opened at that album. Chat apps and social sites read the
// page's preview tags, so these get the album's cover, title and artist (from its Faircamp page).
async function albumPage(request, env, url, path) {
  const slug = path.split("/")[0];
  const page = await env.ASSETS.fetch(new Request(url.origin + "/records/", request));
  const obj = await env.RECORDS.get("site/" + slug + "/index.html");
  if (!obj) return page;
  const html = await obj.text();
  const meta = (p) => ((html.match(new RegExp(`<meta (?:property|name)="${p}" content="([^"]*)"`)) || [])[1] || "");
  const toHere = (u) => u.replace(/^https:\/\/records\.dda\.lv\//, url.origin + APP);
  const title = meta("og:title") || slug;
  const alt = meta("og:image:alt"); // "Cover of <title> by <artist>"
  const artist = (alt.match(/ by (.+)$/) || [])[1] || "";
  const name = artist ? `${artist} — ${title}` : title;
  const desc = "by Dirty Deal Audio";
  const image = toHere(meta("og:image"));
  const set = (value) => ({ element(el) { el.setAttribute("content", value); } });
  return new HTMLRewriter()
    .on("title", { element(el) { el.setInnerContent(`${name} — Dirty Deal Audio`); } })
    .on('meta[name="description"]', set(desc))
    .on('meta[property="og:title"]', set(name))
    .on('meta[property="og:description"]', set(desc))
    .on('meta[property="og:url"]', set(url.origin + "/records/" + slug + "/"))
    .on('meta[property="og:image"]', set(image))
    .on('meta[name="twitter:title"]', set(name))
    .on('meta[name="twitter:description"]', set(desc))
    .on('meta[name="twitter:image"]', set(image))
    .on('link[rel="canonical"]', { element(el) { el.setAttribute("href", url.origin + "/records/" + slug + "/"); } })
    .on('meta[property="og:image:alt"]', set(alt || name))
    .on("head", { element(el) { el.append('<meta property="og:image:width" content="800"><meta property="og:image:height" content="800">', { html: true }); } })
    .transform(page);
}

// /records/ — the list; its link preview shows the newest album's cover.
async function recordsPage(request, env, url) {
  const page = await env.ASSETS.fetch(request);
  const obj = await env.RECORDS.get("site/index.html");
  if (!obj || !page.ok) return page;
  const src = ((await obj.text()).match(/class="release">[\s\S]*?src="([^"]+)"/) || [])[1];
  if (!src) return page;
  const image = url.origin + APP + src.replace(/_\d+\.jpg$/, "_800.jpg");
  const set = { element(el) { el.setAttribute("content", image); } };
  return new HTMLRewriter().on('meta[property="og:image"]', set).on('meta[name="twitter:image"]', set).transform(page);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith(APP)) return fromR2(request, env, url);
    if (url.pathname.startsWith("/newsletter/")) return newsletter(request, env, url);
    if (url.pathname === "/feeds/pixelfed.json") return pixelfed(request, ctx);
    if (url.pathname.startsWith("/api/shop/") || url.pathname === "/api/admin/orders" || url.pathname === "/api/admin/gelato") return shop(request, env, url, ctx);
    if (url.pathname.startsWith("/api/book/") || url.pathname === "/api/admin/bookings") return bookings(request, env, url, ctx);
    if (url.pathname.startsWith("/api/")) return api(request, env, url, ctx);
    if (url.pathname === "/records/") return recordsPage(request, env, url);
    const album = url.pathname.match(/^\/records\/(?!app\/)([\w-]+(?:\/[\w-]+)*)\/?$/);
    if (album) {
      if (!url.pathname.endsWith("/")) return Response.redirect(url.origin + url.pathname + "/" + url.search, 301);
      return albumPage(request, env, url, album[1]);
    }
    return env.ASSETS.fetch(request);
  },
};
