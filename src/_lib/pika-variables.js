// Pika's page variables, rendered the way Pika does (see https://pika.page/manual/variables).
// They can be typed into any post or page, also in the admin panel, e.g.
//   {{ posts_by_year limit: 10 tag: "touring_dome" }}
//   {{ posts tags: residents OR guests without_tag: opencall year: current }}
//   {{ posts_in_stream limit: 5 }}   {{ tags }}  {{ tag_list }}  {{ tag_buttons }}
//   {{ photos masonry zoom tag: aw2026 }}   {{ table_of_contents heading: "On this page" }}
//   {{ newsletter_subscription_form }}  {{ letterbird_form user: dirtydealaudio showheader }}
//   {{ search_form }}   {{ more }} / {{ excerpt }} (markers, not shown)
import fs from "node:fs";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// key: value pairs (values may be "quoted" and joined with AND / OR) and bare flags.
function parseArgs(s) {
  const out = {};
  const re = /(\w+):\s*((?:"[^"]*"|[^\s"]+)(?:\s+(?:AND|OR)\s+(?:"[^"]*"|[^\s"]+))*)|(\w+)/g;
  let m;
  while ((m = re.exec(s))) {
    if (m[3]) { out[m[3]] = true; continue; }
    const raw = m[2];
    const op = / AND /.test(raw) ? "AND" : / OR /.test(raw) ? "OR" : null;
    const parts = (op ? raw.split(new RegExp(`\\s+${op}\\s+`)) : [raw]).map((v) => v.replace(/^"|"$/g, ""));
    out[m[1]] = op ? { op, list: parts } : parts[0];
  }
  return out;
}

const tagTest = (spec, tags) => {
  if (!spec) return true;
  if (typeof spec === "string") return tags.includes(spec);
  return spec.op === "AND" ? spec.list.every((t) => tags.includes(t)) : spec.list.some((t) => tags.includes(t));
};

function selectPosts(posts, a, defLimit) {
  const now = new Date().getUTCFullYear();
  let list = (posts || []).filter((p) => {
    const tags = p.data.topics || [];
    if (!tagTest(a.tag || a.tags, tags)) return false;
    const wo = a.without_tag || a.without_tags;
    if (wo && tagTest(typeof wo === "string" ? wo : { ...wo, op: wo.op }, tags)) return false;
    const y = p.date.getUTCFullYear();
    if (a.year === "current" && y !== now) return false;
    if (a.year === "not_current" && y === now) return false;
    if (a.year && /^\d{4}$/.test(a.year) && y !== Number(a.year)) return false;
    if (a.has_title === "no") return false; // every post here has a title
    return true;
  });
  if (a.sort === "alpha") list = [...list].sort((x, y) => x.data.title.localeCompare(y.data.title));
  const skip = Number(a.skip || 0);
  const limit = Number(a.limit || defLimit);
  return list.slice(skip, skip + limit);
}

// The text of a post as written (front matter removed), for excerpts and photos.
function source(p) {
  try { return fs.readFileSync(p.inputPath, "utf8").replace(/^---[\s\S]*?\n---\n/, ""); } catch { return ""; }
}

function postList(list, byYear) {
  let html = '<ul class="post-list">', last = null;
  for (const p of list) {
    const y = p.date.getUTCFullYear();
    if (byYear && y !== last) { html += `<li class="post-list-year">${y}</li>`; last = y; }
    html += `<li class="post-list-item"><time datetime="${p.date.toISOString()}">${MONTHS[p.date.getUTCMonth()]} ${p.date.getUTCDate()}${byYear ? "" : ", " + y}</time><a href="${p.url}">${esc(p.data.title)}</a></li>`;
  }
  return html + "</ul>";
}

function excerptOf(p) {
  if (p.data.excerpt) return p.data.excerpt;
  const src = source(p).split(/\{\{\s*(?:more|excerpt)\s*\}\}/)[0];
  if (/\.md$/.test(p.inputPath) && !/^\s*</.test(src)) {
    const para = src.trim().split(/\n\s*\n/)[0] || "";
    return `<p>${esc(para.replace(/[*_`#>]/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1"))}</p>`;
  }
  return (src.match(/<p\b[^>]*>[\s\S]*?<\/p>/) || [""])[0];
}

function stream(list, withExcerpts) {
  return list.map((p) => `<blockquote class="post-stream-item">
<h2><a href="${p.url}">${esc(p.data.title)}</a></h2>
<p class="post-stream-date"><time datetime="${p.date.toISOString()}">${MONTHS[p.date.getUTCMonth()]} ${p.date.getUTCDate()}, ${p.date.getUTCFullYear()}</time></p>
${withExcerpts ? excerptOf(p) + `<p><a href="${p.url}">Continue reading…</a></p>` : ""}
</blockquote>`).join("\n");
}

function allTags(posts) {
  const set = new Set();
  for (const p of posts || []) for (const t of p.data.topics || []) set.add(t);
  return [...set].sort((a, b) => a.localeCompare(b));
}

function photos(posts, a) {
  const list = selectPosts(posts, a, 1000);
  const items = [];
  for (const p of list) {
    const imgs = [...source(p).matchAll(/<img\b[^>]*\ssrc="(\/[^"]+)"[^>]*>/g)].map((m) => m[0]);
    const md = [...source(p).matchAll(/!\[[^\]]*\]\((\/[^)\s]+)/g)].map((m) => `<img src="${m[1]}">`);
    for (const tag of [...imgs, ...md].slice(0, a.first_photo ? 1 : Infinity)) {
      const src = (tag.match(/\ssrc="([^"]+)"/) || [])[1];
      const w = Number((tag.match(/\swidth="(\d+)"/) || [])[1] || 0);
      if (w && w <= 200) continue; // badges and icons are left out, as on Pika
      const small = (tag.match(/\ssrcset="([^" ]+) 640w/) || [])[1] || src;
      items.push({ src, small, post: p });
    }
  }
  const limit = Number(a.limit || a.page_size || 48);
  const shown = items.slice(Number(a.skip || 0), Number(a.skip || 0) + limit);
  const cls = ["photo-grid", a.masonry ? "photo-grid--masonry" : "", a.wide ? "photo-grid--wide" : ""].join(" ").trim();
  return `<div class="${cls}">${shown.map((i) => a.zoom
    ? `<figure><img src="${i.small}" data-zoom-src="${i.src}" alt="" loading="lazy" decoding="async"></figure>`
    : `<a href="${i.post.url}" title="${esc(i.post.data.title)}"><img src="${i.small}" alt="" loading="lazy" decoding="async"></a>`).join("")}</div>`;
}

function tableOfContents(html, a) {
  const levels = a.only_headers ? String(a.only_headers).split(/\s+/) : ["h1", "h2", "h3", "h4", "h5", "h6"];
  const items = [];
  const used = new Set();
  const withIds = html.replace(/<(h[1-6])\b([^>]*)>([\s\S]*?)<\/\1>/g, (m, tag, attrs, inner) => {
    if (!levels.includes(tag)) return m;
    const text = inner.replace(/<[^>]+>/g, "").trim();
    if (!text) return m;
    let id = (attrs.match(/\sid="([^"]+)"/) || [])[1];
    if (!id) {
      id = text.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-") || "section";
      let n = 2, base = id; while (used.has(id)) id = `${base}-${n++}`;
      attrs += ` id="${id}"`;
    }
    used.add(id);
    items.push({ level: Number(tag[1]), id, text });
    return `<${tag}${attrs}>${inner}</${tag}>`;
  });
  const min = Math.min(...items.map((i) => i.level), 6);
  const list = items.map((i) => `<li style="margin-left:${(i.level - min) * 1.5}em"><a href="#${i.id}">${esc(i.text)}</a></li>`).join("");
  const toc = `<nav class="toc">${a.heading ? `<h2>${esc(a.heading)}</h2>` : ""}<ul>${list}</ul></nav>`;
  return { html: withIds, toc };
}

export function renderPikaVariables(html, posts, site) {
  // Markdown and editors turn quotes into &quot; or “curly quotes”; inside a variable they mean plain ".
  html = String(html).replace(/\{\{[^}]*\}\}/g, (m) => m.replace(/&quot;|&#34;|&#x22;|[“”„]/g, '"').replace(/&amp;/g, "&"));
  // A variable typed on its own line becomes a paragraph; drop the <p> around it.
  const V = (name) => new RegExp(`(?:<p>\\s*)?\\{\\{\\s*${name}\\b([^}]*)\\}\\}(?:\\s*</p>)?`, "g");

  if (/\{\{\s*table_of_contents/.test(html)) {
    const args = parseArgs((html.match(/\{\{\s*table_of_contents\b([^}]*)\}\}/) || [])[1] || "");
    const { html: withIds, toc } = tableOfContents(html, args);
    html = withIds.replace(V("table_of_contents"), () => toc);
  }
  return html
    .replace(V("posts_by_year"), (m, s) => postList(selectPosts(posts, parseArgs(s), 500), true))
    .replace(V("posts_in_stream"), (m, s) => { const a = parseArgs(s); return stream(selectPosts(posts, a, 20), a.with_excerpts !== "no"); })
    .replace(V("posts"), (m, s) => postList(selectPosts(posts, parseArgs(s), 500), false))
    .replace(V("tag_buttons"), () => `<div class="site-tags">${allTags(posts).map((t) => `<a href="/tag/${t}/">${esc(t)}</a>`).join(" ")}</div>`)
    .replace(V("tag_list"), () => `<ul>${allTags(posts).map((t) => `<li><a href="/tag/${t}/">${esc(t)}</a></li>`).join("")}</ul>`)
    .replace(/\{\{\s*tags\b([^}]*)\}\}/g, (m, s) => { const a = parseArgs(s); return allTags(posts).map((t) => `<a href="/tag/${t}/">${esc(t)}</a>`).join(a.separator ?? ", "); })
    .replace(V("photos"), (m, s) => photos(posts, parseArgs(s)))
    .replace(V("newsletter_subscription_form"), () => `<aside class="site-email-subscribe"><small><p>${site.newsletterText}</p></small>
<form class="newsletter-form" data-newsletter><label class="visually-hidden" for="newsletter-email">Email address</label>
<input id="newsletter-email" type="email" name="email" placeholder="name@website.com" required><input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="hp"><button class="button" type="submit">Subscribe</button></form></aside>`)
    .replace(/\{\{\s*letterbird_form\b([^}]*)\}\}/g, (m, s) => {
      const a = parseArgs(s);
      return `<script data-letterbirduser="${esc(a.user || "dirtydealaudio")}" data-showheader="${a.showheader ? "true" : "false"}" src="https://letterbird.co/embed/v1.js"></script>`;
    })
    .replace(V("search_form"), () => `<form class="search-form" action="https://duckduckgo.com/" method="get" role="search">
<input type="hidden" name="sites" value="dda.lv"><label class="visually-hidden" for="site-search">Search</label>
<input id="site-search" type="search" name="q" placeholder="Search dda.lv" required><button class="button" type="submit">Search</button></form>`)
    .replace(/\{\{\s*(?:more|excerpt)\s*\}\}/g, "");
}
