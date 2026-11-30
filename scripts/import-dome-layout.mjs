// Bring the DDA Dome Layout calculator (made as a Claude artifact) into the web app.
// Usage: node scripts/import-dome-layout.mjs path/to/dome-layout/index.html
// Writes src/apps/dome-layout/index.html, served at /tools/apps/dome-layout/ and shown
// inside the site page /tools/dome-layout/ (src/tools/dome-layout.njk), where it switches to dark colours.
// Changes for the website: self-hosted font, app manifest + offline support,
// a link back to the site, real file downloads, and no "Edit title" button
// (that button saves only inside Claude).
import fs from "node:fs";
import path from "node:path";

const src = process.argv[2];
if (!src) {
  console.error("Usage: node scripts/import-dome-layout.mjs <dome-layout index.html>");
  process.exit(1);
}
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let t = fs.readFileSync(src, "utf8");

function swap(from, to, label) {
  if (!t.includes(from)) throw new Error(`Could not find: ${label}`);
  t = t.replace(from, to);
}

// 1. A proper document head (the artifact's file starts with the viewer's own shell).
t = t.replace(/^<!doctype html><html><head>[\s\S]*?<\/head><body>\s*/i, "");
const head = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="description" content="DDA Dome Layout: speaker positions, wire lengths, strut lengths and loudness for the DDA Speaker Kit geodesic dome.">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/assets/icons/icon-192.png" type="image/png">
<link rel="apple-touch-icon" href="/assets/icons/icon-180.png">
<meta name="theme-color" content="#000000">
<style>[hidden]:not([hidden=until-found i]){display:none!important}img{max-width:100%}
.site-back{max-width:1060px;margin:0 auto 14px;font-size:18px;display:flex;justify-content:space-between;gap:12px}
.site-back a{color:inherit}
.tedit,#tForm{display:none!important}
:root.embedded{--paper:#000!important}
html.embedded body{padding:0 0 24px!important}
html.embedded .site-back{display:none}</style>
<script>if(window.self!==window.top){document.documentElement.classList.add('embedded');document.documentElement.dataset.theme='dark';}</script>
`;
t = head + t;

// 2. Fonts from the site itself, so the calculator also works offline.
t = t.replace(/<meta name="claude:[^>]*>\s*/g, "");
t = t.replace(/<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com">\s*/g, "");
t = t.replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2\?family=VT323[^"]*">/, '<link rel="stylesheet" href="/assets/css/vt323.css">');
swap("</style>\n<main>", "</style>\n</head>\n<body>\n<main>", "end of styles");

// 3. Link back to the site at the top.
swap("<main>\n<header", `<main>\n<nav class="site-back" aria-label="Site"><a href="/">← Dirty Deal Audio</a><a href="/tools/">All tools</a></nav>\n<header`, "page header");

// 4. Downloads: a normal file download on the website.
swap(
  "let dl=null;try{dl=await claude.use('downloads');}catch(_){}",
  "let dl=null;try{dl=await claude.use('downloads');}catch(_){}\n  if(!dl){try{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([j.text],{type:'application/json'}));a.download=j.file;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},1000);s('');return;}catch(_){}}",
  "download code"
);

// 5. Offline support (the site's service worker).
t = t.replace(/<\/body>/i, `<script>if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});</script>\n</body>`);

const out = path.join(root, "src", "apps", "dome-layout", "index.html");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, t);
console.log("Wrote", path.relative(root, out));
