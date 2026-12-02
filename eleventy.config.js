import { renderPikaVariables } from "./src/_lib/pika-variables.js";

// DDA HQ web app — Eleventy configuration.
export default function (eleventyConfig) {
  // Static files copied as they are.
  eleventyConfig.addPassthroughCopy({ "src/assets": "assets" });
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
  eleventyConfig.addPassthroughCopy({ "node_modules/@sveltia/cms/dist/chunks/assets/*.js": "admin/chunks/assets" });
  eleventyConfig.ignores.add("src/apps/**");
  const fontDir = "node_modules/@fontsource/ibm-plex-mono/files/";
  for (const sub of ["latin", "latin-ext"])
    for (const w of [400, 700])
      for (const s of ["normal", "italic"]) {
        const f = `ibm-plex-mono-${sub}-${w}-${s}.woff2`;
        eleventyConfig.addPassthroughCopy({ [fontDir + f]: `assets/fonts/${f}` });
      }

  // Posts, newest first (drafts from the admin panel are left out).
  // Drafts and scheduled posts (dated in the future) are left out until they are due.
  const isLive = (p) => !p.data.draft && p.date <= new Date();
  const published = (api) => api.getFilteredByTag("post").filter(isLive).sort((a, b) => b.date - a.date);
  // Published posts that also had a preview link: the old link leads to the post.
  eleventyConfig.addCollection("previewRedirects", (api) =>
    api.getFilteredByTag("post").filter((p) => isLive(p) && p.data.preview_key).map((p) => ({ from: `/preview/${p.data.preview_key}/`, to: p.url })));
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
  eleventyConfig.addFilter("money", (n) => "€" + Number(n || 0).toFixed(2).replace(/\.00$/, ""));
  eleventyConfig.addFilter("longDate", (d) => `${monthsLong[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`);
  eleventyConfig.addFilter("year", (d) => d.getUTCFullYear());
  eleventyConfig.addFilter("isoDate", (d) => new Date(d).toISOString());
  eleventyConfig.addFilter("absolute", (html, base) =>
    String(html).replace(/(href|src)="\/(?!\/)/g, `$1="${base}/`)
  );
  eleventyConfig.addFilter("stripHtml", (s) => String(s || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
  eleventyConfig.addFilter("truncate", (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s));
  eleventyConfig.addFilter("head", (arr, n) => (arr || []).slice(0, n));
  // First image in a piece of content (for link previews); only the site's own images.
  eleventyConfig.addFilter("firstImage", (html) => (String(html).match(/<img\b[^>]*\ssrc="(\/[^"]+)"/) || [])[1] || "");
  eleventyConfig.addFilter("isExternal", (href) => /^https?:\/\//.test(href));

  // Pika's page variables ({{ posts_by_year … }}, {{ photos }}, {{ newsletter_subscription_form }} …)
  eleventyConfig.addFilter("pika", (html, posts, site) => renderPikaVariables(html, posts, site));

  return {
    dir: { input: "src", includes: "_includes", layouts: "_includes/layouts", data: "_data", output: "_site" },
    htmlTemplateEngine: "njk",
    markdownTemplateEngine: "njk",
  };
}
