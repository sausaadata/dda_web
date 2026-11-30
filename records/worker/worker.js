// DDA Records: serves the Faircamp music site from the R2 bucket "dda-records" (folder "site/").
export default {
  async fetch(request, env) {
    if (!["GET", "HEAD"].includes(request.method)) return new Response("Method not allowed", { status: 405 });
    const url = new URL(request.url);
    let path = decodeURIComponent(url.pathname);
    // folders → their index.html; addresses without an extension and without a slash → add the slash
    if (path.endsWith("/")) path += "index.html";
    else if (!/\.[a-z0-9]+$/i.test(path.split("/").pop())) return Response.redirect(url.origin + url.pathname + "/" + url.search, 301);
    const key = "site" + path;

    const range = request.headers.get("range");
    const obj = await env.BUCKET.get(key, { range: request.headers, onlyIf: request.headers });
    if (!obj) {
      const notFound = await env.BUCKET.get("site/404.html");
      return new Response(notFound ? notFound.body : "Not found", { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
    }
    const headers = new Headers();
    obj.writeHttpMetadata(headers);
    headers.set("etag", obj.httpEtag);
    headers.set("accept-ranges", "bytes");
    // pages change with each new build; audio, images and downloads keep their file names, so they can be cached long
    headers.set("cache-control", key.endsWith(".html") ? "public, max-age=300" : "public, max-age=604800");
    if (url.hostname.endsWith(".workers.dev")) headers.set("x-robots-tag", "noindex");
    if (!("body" in obj)) return new Response(null, { status: 304, headers });
    if (range && obj.range) {
      const { offset = 0, length } = obj.range;
      headers.set("content-range", `bytes ${offset}-${offset + length - 1}/${obj.size}`);
      headers.set("content-length", String(length));
      return new Response(request.method === "HEAD" ? null : obj.body, { status: 206, headers });
    }
    headers.set("content-length", String(obj.size));
    return new Response(request.method === "HEAD" ? null : obj.body, { headers });
  },
};
