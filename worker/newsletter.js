// DDA's own mailing list, run by the dda-web Worker. No outside newsletter service:
// subscribers are kept as small private files in the R2 bucket (folder "newsletter/"), and email
// goes out through Cloudflare's own email sending (the EMAIL binding in wrangler.jsonc).
//
// Visitors:   POST /newsletter/subscribe        { email }  → a confirmation email ("double opt-in")
//             GET  /newsletter/confirm?id=&t=             → subscribed
//             GET  /newsletter/unsubscribe?id=&t=         → page with an "Unsubscribe" button
//             POST /newsletter/unsubscribe?id=&t=         → unsubscribed (also the one-click
//                                                           unsubscribe that mail apps offer)
// Admin page (/admin/newsletter.html), signed in with the same GitHub token as the admin panel:
//             GET  /newsletter/admin/list                 → subscribers
//             POST /newsletter/admin/import  { emails }   → add confirmed subscribers (e.g. from Pika)
//             POST /newsletter/admin/remove  { email }
//             POST /newsletter/admin/send    { path, test?, to?, offset? } → email a post
//             POST /newsletter/admin/resend-confirmations → for sign-ups made before email worked

const REPO = "sausaadata/dda_web";
const PREFIX = "newsletter/subscribers/";
const FROM = { email: "news@dda.lv", name: "Dirty Deal Audio" };
const BATCH = 25; // emails per request; the admin page keeps asking until all are sent

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const validEmail = (e) => typeof e === "string" && e.length <= 254 && /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[a-z]{2,}$/i.test(e);

async function sha(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}
const randomToken = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

// ---- storage: one small JSON file per subscriber ----
const idOf = (email) => sha(email.trim().toLowerCase());
async function getSub(env, id) {
  const o = await env.RECORDS.get(PREFIX + id + ".json");
  return o ? o.json() : null;
}
const putSub = (env, sub) => env.RECORDS.put(PREFIX + sub.id + ".json", JSON.stringify(sub), { httpMetadata: { contentType: "application/json" } });
async function allSubs(env) {
  const out = [];
  let cursor;
  do {
    const page = await env.RECORDS.list({ prefix: PREFIX, cursor, limit: 1000 });
    const subs = await Promise.all(page.objects.map((o) => env.RECORDS.get(o.key).then((r) => r && r.json())));
    out.push(...subs.filter(Boolean));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out.sort((a, b) => a.email.localeCompare(b.email));
}

// ---- sending: the only place that talks to the email service ----
export async function sendEmail(env, { to, subject, html, text, headers = {} }) {
  if (!env.EMAIL) throw new Error("Email sending is not switched on yet (dda.lv must be set up for Cloudflare email sending).");
  await env.EMAIL.send({ to, from: FROM, replyTo: "kristaps@dda.lv", subject, html, text, headers });
}

const links = (origin, sub) => ({
  confirm: `${origin}/newsletter/confirm?id=${sub.id}&t=${sub.token}`,
  unsubscribe: `${origin}/newsletter/unsubscribe?id=${sub.id}&t=${sub.token}`,
});

// a simple email layout that reads well in light and dark mail apps
const emailLayout = (origin, body, footer) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark"></head>
<body style="margin:0;padding:24px 12px;background:#ffffff;color:#111111;font:16px/1.6 'IBM Plex Mono',ui-monospace,Menlo,Consolas,monospace">
<div style="max-width:640px;margin:0 auto">
<p style="margin:0 0 24px"><a href="${origin}/" style="color:#111111;text-decoration:none;font-weight:700"><img src="${origin}/assets/logo.png" width="48" height="48" alt="" style="vertical-align:middle;border-radius:8px;margin-right:12px">Dirty Deal Audio</a></p>
${body}
<hr style="border:0;border-top:1px solid #dddddd;margin:32px 0 16px">
<p style="font-size:13px;color:#666666;margin:0">${footer}</p>
</div></body></html>`;

async function sendConfirmation(env, origin, sub) {
  const l = links(origin, sub);
  await sendEmail(env, {
    to: sub.email,
    subject: "Please confirm your subscription to Dirty Deal Audio news",
    html: emailLayout(origin, `<p>Hello!</p><p>Someone (hopefully you) asked to get news from Dirty Deal Audio at this address — not more than once a month: open calls, workshops, presentations, touring dome events, tutorials and other news.</p>
<p style="margin:24px 0"><a href="${l.confirm}" style="display:inline-block;background:#62a0ea;color:#000000;text-decoration:none;font-weight:700;padding:10px 20px;border-radius:999px">Yes, subscribe me</a></p>
<p>If it wasn't you, just ignore this email; you won't get anything else from us.</p>`, `Dirty Deal Audio · Laidi Palace, Kuldīga region, Latvia · <a href="${origin}/" style="color:#666666">dda.lv</a>`),
    text: `Please confirm your subscription to Dirty Deal Audio news:\n${l.confirm}\n\nIf it wasn't you, just ignore this email.`,
  });
}

// ---- a post, made into an email ----
async function postEmail(env, origin, path) {
  const res = await env.ASSETS.fetch(new Request(origin + path));
  if (!res.ok) throw new Error(`The post ${path} was not found (is it published?)`);
  const page = await res.text();
  const title = ((page.match(/<h1 class="page-title">([\s\S]*?)<\/h1>/) || [])[1] || "Dirty Deal Audio").trim();
  let body = (page.match(/<article class="site-post">[\s\S]*?<div class="trix-content">([\s\S]*?)<\/div>\s*<footer class="site-meta">/) || [])[1] || "";
  body = body
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<iframe\b[^>]*src="([^"]+)"[^>]*>[\s\S]*?<\/iframe>/gi, (m, src) => `<p><a href="${src.replace("youtube-nocookie.com/embed/", "youtube.com/watch?v=")}">▶ Watch the video</a></p>`)
    .replace(/\s(?:srcset|sizes|loading|decoding)="[^"]*"/g, "")
    .replace(/(href|src)="\/(?!\/)/g, `$1="${origin}/`)
    .replace(/<img\b/g, '<img style="max-width:100%;height:auto;border-radius:8px"')
    .replace(/<blockquote\b([^>]*)>/g, (m, attrs) => { const c = (attrs.match(/card-(\w+)/) || [])[1]; return `<div style="background:${{ red: "#f7d4d4", orange: "#fbe0cc", yellow: "#f8efc2", green: "#d3efdc", blue: "#d6e1f8", purple: "#e6d7f2" }[c] || "#f2f2f2"};border-radius:8px;padding:18px;margin:0 0 20px">`; }).replace(/<\/blockquote>/g, "</div>")
    .replace(/<mark class="highlight-bg-(\w+)">/g, (m, c) => `<mark style="background:${{ red: "#f7c5c5", orange: "#fbd3b8", yellow: "#f8eaa8", green: "#bfe8cc", blue: "#c3d3f5", purple: "#dcc6ee" }[c] || "#eeeeee"};color:inherit">`)
    .replace(/<span class="text-color-(\w+)">/g, (m, c) => `<span style="color:${{ red: "#c01c28", orange: "#c64600", yellow: "#9c6e00", green: "#26a269", blue: "#1a5fb4", purple: "#813d9c" }[c] || "inherit"}">`)
    .replace(/<a\b(?![^>]*style=)/g, '<a style="color:#1a5fb4"');
  const text = body.replace(/<br\s*\/?>/g, "\n").replace(/<\/(p|h\d|li|div)>/g, "\n\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\n{3,}/g, "\n\n").trim();
  return { title: title.replace(/<[^>]+>/g, ""), body, text, url: origin + path };
}

async function sendPostTo(env, origin, post, sub) {
  const l = links(origin, sub);
  await sendEmail(env, {
    to: sub.email,
    subject: post.title,
    html: emailLayout(origin, `<h1 style="font-size:26px;line-height:1.3;margin:0 0 20px">${esc(post.title)}</h1>${post.body}<p><a href="${post.url}" style="color:#1a5fb4">Read on dda.lv</a></p>`,
      `You get this because you subscribed to Dirty Deal Audio news. <a href="${l.unsubscribe}" style="color:#666666">Unsubscribe</a> · <a href="https://letterbird.co/dirtydealaudio" style="color:#666666">Reply</a>`),
    text: `${post.title}\n\n${post.text}\n\nRead on dda.lv: ${post.url}\n\nUnsubscribe: ${l.unsubscribe}`,
    headers: { "List-Unsubscribe": `<${l.unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  });
}

// ---- small pages shown in the browser, with the site's look ----
const page = (title, html) => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)} — Dirty Deal Audio</title><link rel="stylesheet" href="/assets/css/fonts.css"><link rel="stylesheet" href="/assets/css/style.css"></head>
<body><header class="site-header"><a class="site-header-avatar-link" href="/"><img class="avatar" src="/assets/logo.png" alt=""></a><div><div class="site-title"><a href="/">Dirty Deal Audio</a></div></div></header><hr>
<main class="trix-content"><h1>${esc(title)}</h1>${html}<p><a href="/">Go to dda.lv</a></p></main></body></html>`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });

// ---- the admin: anyone who may change the site's GitHub repository ----
export async function isAdmin(request) {
  const auth = request.headers.get("authorization") || "";
  const token = auth.replace(/^(token|Bearer)\s+/i, "");
  if (!token) return false;
  const r = await fetch(`https://api.github.com/repos/${REPO}`, { headers: { authorization: `Bearer ${token}`, "user-agent": "dda-web-newsletter", accept: "application/vnd.github+json" } });
  if (!r.ok) return false;
  const repo = await r.json();
  return !!(repo.permissions && (repo.permissions.push || repo.permissions.admin));
}

export async function newsletter(request, env, url) {
  const origin = url.origin;
  const path = url.pathname.replace(/\/+$/, "");

  if (path === "/newsletter/subscribe" && request.method === "POST") {
    const data = (request.headers.get("content-type") || "").includes("json") ? await request.json().catch(() => ({})) : Object.fromEntries(await request.formData());
    if (data.website) return json({ ok: true }); // a hidden field only robots fill in
    const email = String(data.email || "").trim();
    if (!validEmail(email)) return json({ ok: false, message: "Please check the email address." }, 400);
    const id = await idOf(email);
    let sub = await getSub(env, id);
    if (sub && sub.status === "active") return json({ ok: true, message: "You are already subscribed — thank you!" });
    const now = new Date().toISOString();
    if (sub && sub.status === "pending" && sub.mailed && Date.now() - Date.parse(sub.asked || 0) < 10 * 60 * 1000)
      return json({ ok: true, message: "We just sent you an email — please click the link in it." });
    sub = { ...(sub || {}), id, email, status: "pending", token: sub?.token || randomToken(), created: sub?.created || now, asked: now, source: sub?.source || (data.source === "download" ? "download" : "website") };
    await putSub(env, sub);
    try {
      await sendConfirmation(env, origin, sub);
      sub.mailed = true;
      await putSub(env, sub);
      return json({ ok: true, message: "Almost done: we sent you an email — please click the link in it to confirm." });
    } catch (e) {
      // the address is kept; the confirmation goes out once email sending works
      return json({ ok: true, message: "Thank you! We saved your address and will send you a confirmation email soon." });
    }
  }

  if (path === "/newsletter/confirm") {
    const sub = await getSub(env, url.searchParams.get("id") || "");
    if (!sub || sub.token !== url.searchParams.get("t")) return page("Link not valid", "<p>This confirmation link is not valid. Please sign up again on the site.</p>");
    if (sub.status !== "active") { sub.status = "active"; sub.confirmed = new Date().toISOString(); await putSub(env, sub); }
    return page("You are subscribed", `<p>Thank you! <strong>${esc(sub.email)}</strong> will get DDA news — not more than once a month.</p><p>Every email has a link to unsubscribe.</p>`);
  }

  if (path === "/newsletter/unsubscribe") {
    const sub = await getSub(env, url.searchParams.get("id") || "");
    if (!sub || sub.token !== url.searchParams.get("t")) return page("Link not valid", "<p>This link is not valid. Write to kristaps@dda.lv and we will remove your address.</p>");
    if (request.method === "POST") {
      sub.status = "unsubscribed"; sub.unsubscribed = new Date().toISOString();
      await putSub(env, sub);
      return page("Unsubscribed", `<p><strong>${esc(sub.email)}</strong> will not get DDA news any more. Sorry to see you go!</p>`);
    }
    if (sub.status === "unsubscribed") return page("Unsubscribed", `<p><strong>${esc(sub.email)}</strong> is not on the list.</p>`);
    return page("Unsubscribe", `<p>Stop sending DDA news to <strong>${esc(sub.email)}</strong>?</p><form method="post"><button class="button" type="submit">Unsubscribe</button></form>`);
  }

  if (path.startsWith("/newsletter/admin/")) {
    if (!(await isAdmin(request))) return json({ ok: false, message: "Sign in to the admin panel first (GitHub token)." }, 401);
    const action = path.slice("/newsletter/admin/".length);
    const data = request.method === "POST" ? await request.json().catch(() => ({})) : {};

    if (action === "list") {
      const subs = await allSubs(env);
      return json({ ok: true, emailReady: !!env.EMAIL, subscribers: subs.map(({ email, status, source, created, confirmed }) => ({ email, status, source, created, confirmed })) });
    }
    if (action === "import") {
      let added = 0, skipped = 0;
      const now = new Date().toISOString();
      for (const raw of (data.emails || []).slice(0, 5000)) {
        const email = String(raw).trim();
        if (!validEmail(email)) { skipped++; continue; }
        const id = await idOf(email);
        const old = await getSub(env, id);
        if (old && old.status !== "pending") { skipped++; continue; } // keeps unsubscribes
        await putSub(env, { id, email, status: "active", token: old?.token || randomToken(), created: old?.created || now, confirmed: now, source: data.source || "import" });
        added++;
      }
      return json({ ok: true, added, skipped });
    }
    if (action === "update") {
      // change an address and/or its status: subscribed (active), unsubscribed, waiting (pending)
      const oldId = await idOf(String(data.email || ""));
      const sub = await getSub(env, oldId);
      if (!sub) return json({ ok: false, message: "That address is not on the list." }, 404);
      const newEmail = String(data.newEmail || sub.email).trim();
      if (!validEmail(newEmail)) return json({ ok: false, message: "Please check the new address." }, 400);
      if (["active", "unsubscribed", "pending"].includes(data.status)) {
        sub.status = data.status;
        if (data.status === "active" && !sub.confirmed) sub.confirmed = new Date().toISOString();
      }
      const newId = await idOf(newEmail);
      if (newId !== oldId) {
        if (await getSub(env, newId)) return json({ ok: false, message: "The new address is already on the list." }, 409);
        await env.RECORDS.delete(PREFIX + oldId + ".json");
        sub.id = newId;
        sub.token = randomToken();
      }
      sub.email = newEmail;
      await putSub(env, sub);
      return json({ ok: true });
    }
    if (action === "remove") {
      const id = await idOf(String(data.email || ""));
      await env.RECORDS.delete(PREFIX + id + ".json");
      return json({ ok: true });
    }
    if (action === "resend-confirmations") {
      const pending = (await allSubs(env)).filter((s) => s.status === "pending");
      let sent = 0;
      for (const sub of pending.slice(0, BATCH)) { await sendConfirmation(env, origin, sub); sub.asked = new Date().toISOString(); sub.mailed = true; await putSub(env, sub); sent++; }
      return json({ ok: true, sent, left: Math.max(0, pending.length - BATCH) });
    }
    if (action === "send") {
      if (!/^\/(posts|preview)\/[\w\-./]+\/$/.test(data.path || "")) return json({ ok: false, message: "Choose a post." }, 400);
      const post = await postEmail(env, origin, data.path);
      if (data.test) {
        if (!validEmail(data.to)) return json({ ok: false, message: "Give an email address for the test." }, 400);
        await sendPostTo(env, origin, post, { id: "test", token: "test", email: data.to });
        return json({ ok: true, sent: 1, done: true, title: post.title });
      }
      const active = (await allSubs(env)).filter((s) => s.status === "active");
      const key = "newsletter/sent/" + data.path.replace(/\W+/g, "_") + ".json";
      const done = new Set((await env.RECORDS.get(key).then((o) => o && o.json())) || []);
      const todo = active.filter((s) => !done.has(s.id)).slice(0, BATCH);
      const failed = [];
      for (const sub of todo) {
        try { await sendPostTo(env, origin, post, sub); done.add(sub.id); } catch (e) { failed.push(sub.email + ": " + e.message); }
      }
      await env.RECORDS.put(key, JSON.stringify([...done]));
      const left = active.filter((s) => !done.has(s.id)).length;
      return json({ ok: failed.length === 0, title: post.title, sent: todo.length - failed.length, total: active.length, alreadySent: done.size, left, done: left === 0 || failed.length === todo.length, failed });
    }
    return json({ ok: false, message: "Unknown action" }, 404);
  }
  return json({ ok: false, message: "Not found" }, 404);
}
