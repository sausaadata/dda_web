// DDA HQ web app — Eleventy configuration.
export default function (eleventyConfig) {
  // Static files copied as they are.
  eleventyConfig.addPassthroughCopy({ "src/assets": "assets" });
  eleventyConfig.addPassthroughCopy({ "src/_redirects": "_redirects" });
  eleventyConfig.addPassthroughCopy({ "src/_headers": "_headers" });
  eleventyConfig.addPassthroughCopy({ "src/manifest.webmanifest": "manifest.webmanifest" });
  eleventyConfig.addPassthroughCopy({ "src/sw.js": "sw.js" });
  // The font is self-hosted, so the app also looks right offline.
  // Tools (stand-alone apps such as DDA Dome Layout) are copied as they are, to /tools/apps/<name>/,
  // and shown inside site pages (src/tools/<name>.njk).
  eleventyConfig.addPassthroughCopy({ "src/apps": "tools/apps" });
  // Admin panel (Sveltia CMS): the editor's page and settings, and the editor itself from npm.
  eleventyConfig.addPassthroughCopy({ "src/admin": "admin" });
  eleventyConfig.ignores.add("src/admin/**");
  eleventyConfig.addPassthroughCopy({ "node_modules/@sveltia/cms/dist/sveltia-cms.js": "admin/sveltia-cms.js" });
  eleventyConfig.addPassthroughCopy({ "node_modules/@sveltia/cms/dist/chunks/*.js": "admin/chunks" });
  eleventyConfig.ignores.add("src/apps/**");
  const fontDir = "node_modules/@fontsource/ibm-plex-mono/files/";
  for (const sub of ["latin", "latin-ext"])
    for (const w of [400, 700])
      for (const s of ["normal", "italic"]) {
        const f = `ibm-plex-mono-${sub}-${w}-${s}.woff2`;
        eleventyConfig.addPassthroughCopy({ [fontDir + f]: `assets/fonts/${f}` });
      }

  // Posts, newest first (drafts from the admin panel are left out).
  const published = (api) => api.getFilteredByTag("post").filter((p) => !p.data.draft).sort((a, b) => b.date - a.date);
  eleventyConfig.addCollection("posts", (api) => published(api));
  // Every topic used by a post, with its posts (for /tag/<name>/ pages).
  eleventyConfig.addCollection("topics", (api) => {
    const map = new Map();
    for (const p of published(api))
      for (const t of p.data.topics || []) map.set(t, [...(map.get(t) || []), p]);
    return [...map].map(([name, posts]) => ({ name, posts })).sort((a, b) => a.name.localeCompare(b.name));
  });

  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthsLong = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  eleventyConfig.addFilter("shortDate", (d) => `${months[d.getUTCMonth()]} ${d.getUTCDate()}`);
  eleventyConfig.addFilter("longDate", (d) => `${monthsLong[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`);
  eleventyConfig.addFilter("year", (d) => d.getUTCFullYear());
  eleventyConfig.addFilter("isoDate", (d) => new Date(d).toISOString());
  eleventyConfig.addFilter("absolute", (html, base) =>
    String(html).replace(/(href|src)="\/(?!\/)/g, `$1="${base}/`)
  );
  eleventyConfig.addFilter("stripHtml", (s) => String(s || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
  eleventyConfig.addFilter("truncate", (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s));
  eleventyConfig.addFilter("head", (arr, n) => (arr || []).slice(0, n));
  eleventyConfig.addFilter("isExternal", (href) => /^https?:\/\//.test(href));

  // Pika's in-text codes, rendered the way Pika did:
  //   {{ posts_by_year limit: 10 tag: "touring_dome" }}  → list of posts with that tag, by year
  //   {{ newsletter_subscription_form }}                 → newsletter text and sign-up form
  //   {{ letterbird_form user: dirtydealaudio showheader }} → Letterbird contact form
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const postList = (posts) => {
    let html = '<ul class="post-list">', last = null;
    for (const p of posts) {
      const y = p.date.getUTCFullYear();
      if (y !== last) { html += `<li class="post-list-year">${y}</li>`; last = y; }
      html += `<li class="post-list-item"><time datetime="${p.date.toISOString()}">${months[p.date.getUTCMonth()]} ${p.date.getUTCDate()}</time><a href="${p.url}">${esc(p.data.title)}</a></li>`;
    }
    return html + "</ul>";
  };
  const subscribe = (site) => `<hr><aside class="site-email-subscribe"><small><p>${site.newsletterText}</p></small>
<form class="newsletter-form" data-newsletter><label class="visually-hidden" for="newsletter-email">Email address</label>
<input id="newsletter-email" type="email" name="email" placeholder="name@website.com" required><button class="button" type="submit">Subscribe</button></form></aside>`;
  eleventyConfig.addFilter("pika", (html, posts, site) =>
    String(html)
      .replace(/(?:<p>\s*)?\{\{\s*posts_by_year\b([^}]*)\}\}(?:\s*<\/p>)?/g, (m, args) => {
        const limit = Number((args.match(/limit:\s*(\d+)/) || [])[1] || 1000);
        const tag = (args.match(/tag:\s*"([^"]+)"/) || [])[1];
        const list = (posts || []).filter((p) => !tag || (p.data.topics || []).includes(tag)).slice(0, limit);
        return postList(list);
      })
      .replace(/(?:<p>\s*)?\{\{\s*newsletter_subscription_form\s*\}\}(?:\s*<\/p>)?/g, () => subscribe(site))
      .replace(/\{\{\s*letterbird_form\b([^}]*)\}\}/g, (m, args) => {
        const user = (args.match(/user:\s*([\w-]+)/) || [])[1] || "dirtydealaudio";
        const header = /\bshowheader\b/.test(args) ? "true" : "false";
        return `<script data-letterbirduser="${esc(user)}" data-showheader="${header}" src="https://letterbird.co/embed/v1.js"></script>`;
      })
  );

  return {
    dir: { input: "src", includes: "_includes", layouts: "_includes/layouts", data: "_data", output: "_site" },
    htmlTemplateEngine: "njk",
    markdownTemplateEngine: "njk",
  };
}
