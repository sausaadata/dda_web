// dda-web Worker: the website's own files (built by Eleventy into _site/) come from static assets;
// the music site (Faircamp build in the R2 bucket "dda-records", folder "site/") is served at /records/app/;
// the mailing list (worker/newsletter.js) answers at /newsletter/.
import { newsletter } from "./newsletter.js";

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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith(APP)) return fromR2(request, env, url);
    if (url.pathname.startsWith("/newsletter/")) return newsletter(request, env, url);
    return env.ASSETS.fetch(request);
  },
};
