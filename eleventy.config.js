// DDA HQ web app — Eleventy configuration.
export default function (eleventyConfig) {
  // Static files copied as they are.
  eleventyConfig.addPassthroughCopy({ "src/assets": "assets" });
  eleventyConfig.addPassthroughCopy({ "src/_redirects": "_redirects" });
  eleventyConfig.addPassthroughCopy({ "src/_headers": "_headers" });
  eleventyConfig.addPassthroughCopy({ "src/manifest.webmanifest": "manifest.webmanifest" });
  eleventyConfig.addPassthroughCopy({ "src/sw.js": "sw.js" });
  // The font is self-hosted, so the app also looks right offline.
  // Tools (stand-alone apps such as DDA Dome Layout) are copied as they are, to /tools/<name>/.
  eleventyConfig.addPassthroughCopy({ "src/apps": "tools" });
  eleventyConfig.ignores.add("src/apps/**");
  for (const f of ["vt323-latin-400-normal.woff2", "vt323-latin-ext-400-normal.woff2"])
    eleventyConfig.addPassthroughCopy({ [`node_modules/@fontsource/vt323/files/${f}`]: `assets/fonts/${f}` });
  const fontDir = "node_modules/@fontsource/ibm-plex-mono/files/";
  for (const sub of ["latin", "latin-ext"])
    for (const w of [400, 700])
      for (const s of ["normal", "italic"]) {
        const f = `ibm-plex-mono-${sub}-${w}-${s}.woff2`;
        eleventyConfig.addPassthroughCopy({ [fontDir + f]: `assets/fonts/${f}` });
      }

  // Posts, newest first.
  eleventyConfig.addCollection("posts", (api) =>
    api.getFilteredByTag("post").sort((a, b) => b.date - a.date)
  );
  // Every topic used by a post, with its posts (for /tag/<name>/ pages).
  eleventyConfig.addCollection("topics", (api) => {
    const map = new Map();
    for (const p of api.getFilteredByTag("post").sort((a, b) => b.date - a.date))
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

  return {
    dir: { input: "src", includes: "_includes", layouts: "_includes/layouts", data: "_data", output: "_site" },
    htmlTemplateEngine: "njk",
    markdownTemplateEngine: "njk",
  };
}
