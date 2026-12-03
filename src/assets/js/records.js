// DDA HQ web app — the Records player and in-site page changes.
//
// The music site (Faircamp, at /records/app/) runs in a frame that lives outside the page content
// (in #records-dock). Links inside dda.lv swap only the page content, so the frame, and the music
// in it, keeps playing while visitors read the blog and other pages. Away from Records, a playing
// player shrinks into a small bar at the bottom of the screen.
(() => {
  const dock = document.getElementById("records-dock");
  if (!dock) return;

  // ---------- the look of the music site inside the frame ----------
  const CSS = `
    html, body, .layout { min-height: 0 !important; height: auto !important; overflow: hidden !important; scroll-behavior: auto !important; }
    body { background: #000 !important; }
    body, button, input, select { font-family: "IBM Plex Mono", ui-monospace, monospace !important; }
    .layout > header, .layout > footer, #browser, .home_image, .js_notice { display: none !important; }
    main > .page:has(.page_split.home_split, .home_image) { display: none !important; }
    /* the same column as the rest of the site: content from edge to edge */
    main, main > .page, .page_center, .page_grid, .page_split { padding-left: 0 !important; padding-right: 0 !important; margin-left: 0 !important; margin-right: 0 !important; max-width: none !important; width: 100% !important; }
    main > .page:first-child { padding-top: 0 !important; margin-top: 0 !important; }
    h1 { font-weight: 700 !important; }
    .page_grid > div { margin: 0 !important; max-width: none !important; width: 100% !important; display: grid !important; grid-template-columns: repeat(3, minmax(0, 1fr)) !important; gap: 27px 18px !important; }
    .page_grid .release { width: auto !important; max-width: none !important; margin: 0 !important; }
    .page_grid .release img { width: 100% !important; height: auto !important; aspect-ratio: 1; object-fit: cover; }
    @media (max-width: 520px) { .page_grid > div { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; } }
    @media (min-width: 1100px) { .page_grid > div { grid-template-columns: repeat(4, minmax(0, 1fr)) !important; } }
    @media (min-width: 1500px) { .page_grid > div { grid-template-columns: repeat(5, minmax(0, 1fr)) !important; } }
    /* album page: the cover across the whole column, the title and buttons below it */
    .page_split:has(> .cover) { display: block !important; }
    .page_split > .cover a.image { pointer-events: none !important; cursor: default !important; }
    .page_split > .cover, .page_split > .cover a.image, .page_split > .cover img { display: block !important; width: 100% !important; max-width: none !important; height: auto !important; margin: 0 0 1.5rem !important; }
    .page_split > .abstract { width: 100% !important; max-width: none !important; padding: 0 !important; }
    /* the look of the rest of the site: text, links, cards, fields and buttons */
    body { color: #fff !important; }
    h1 { font-size: 34px !important; line-height: 1.36 !important; }
    .text, .synopsis { font-size: 17px !important; line-height: 1.6 !important; }
    main a:not(.image):not(.release a):not(.listen_next a):not(.track a.title):not(.docked_player a), .text a { color: #62a0ea !important; text-decoration: underline !important; text-underline-offset: 2px !important; }
    .page_more { background: rgba(255, 255, 255, 0.05) !important; border-radius: 8px !important; padding: 27px !important; margin: 0 0 27px !important; box-sizing: border-box !important; }
    .page_more > * { background: none !important; backdrop-filter: none !important; padding: 0 !important; margin: 0 !important; max-width: none !important; width: 100% !important; }
    .page_more > * + * { margin-top: 1rem !important; }
    .page_center { padding: 0 !important; display: block !important; }
    .page_center > div { max-width: none !important; width: 100% !important; margin: 0 0 48px !important; }
    main > .page:has(.page_center) { padding-top: 0 !important; margin-top: 0 !important; }
    main input[type="text"], main input[type="number"] { background: #000 !important; color: #fff !important; border: 1px solid rgba(255, 255, 255, 0.2) !important; border-radius: 8px !important; height: 36px !important; box-sizing: border-box !important; font: inherit !important; }
    main form button, main a.button { background: #62a0ea !important; color: #000 !important; border: 0 !important; border-radius: 999px !important; height: 36px !important; padding: 0 18px !important; font-weight: 600 !important; }
    .actions.primary .emphasized { background: #62a0ea !important; color: #000 !important; }
    /* player bar: a thicker timeline, easier to grab and move */
    .docked_player .timeline { height: 22px !important; margin-bottom: 0 !important; }
    .docked_player .timeline .base, .docked_player .timeline .progress { height: 8px !important; bottom: 7px !important; }
    .docked_player .timeline .base { background: rgba(255, 255, 255, 0.15) !important; }
    .docked_player { background: #000 !important; border: 0 !important; box-shadow: none !important; }
    .docked_player .timeline:hover > div, .docked_player .timeline.focus:not(.focus_from_click) > div { height: 12px !important; bottom: 5px !important; }
    /* download page: only the download links */
    .download_hints { display: none !important; }
    /* release dates */
    .dda_date { color: rgba(255, 255, 255, 0.65) !important; font-size: 0.9em; }
    .page_grid .dda_date { font-size: 14px; }
    /* player: "Artist — Track" on one line */
    .docked_player .title_wrapper { flex-direction: row !important; align-items: baseline; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    .docked_player .title_wrapper .artists, .docked_player .title_wrapper .dda_artist { order: -1; color: #fff !important; font-size: inherit !important; white-space: nowrap; }
    .docked_player .title_wrapper .artists::after, .docked_player .title_wrapper .dda_artist::after { content: "\\00a0—\\00a0"; }
    .docked_player .title_wrapper .artists a { color: #fff !important; text-decoration: none !important; pointer-events: none !important; }
    /* track names are plain text, not links (the play buttons play them) */
    main .track a.title, main .docked_player a.title, .docked_player .track_info a { pointer-events: none !important; cursor: default !important; color: #fff !important; text-decoration: none !important; }
    /* "Listen next": three small covers in a row */
    .listen_next { margin: 0 0 27px !important; width: 100% !important; max-width: none !important; flex: 0 0 100% !important; box-sizing: border-box; }
    .listen_next h2 { font-size: 25.5px !important; font-weight: 700 !important; margin: 0 0 18px !important; }
    .listen_next > div { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
    .listen_next a { color: #62a0ea !important; text-decoration: none !important; font-size: 15px; line-height: 1.4; }
    .listen_next img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; margin: 0 0 8px; }
    .listen_next .ln_title { display: block; text-decoration: underline; text-underline-offset: 2px; }
    .listen_next .ln_artists { display: block; color: rgba(255, 255, 255, 0.65); text-decoration: none !important; }
    main .listen_next a { text-decoration: none !important; }
    main .listen_next .ln_back { margin: 27px 0 0 !important; }
    main .listen_next .ln_back a { text-decoration: underline !important; text-underline-offset: 2px; font-size: 17px; }
    /* phones: nothing may be wider than the column; long web addresses wrap */
    html, body, .layout, main, main > .page, .page_split, .page_split > *, .page_more, .page_more > *, .tracks, .track { max-width: 100% !important; min-width: 0 !important; box-sizing: border-box !important; }
    .text a, .page_more a { overflow-wrap: anywhere !important; }
    .text, h1, .release_artists, .release a { overflow-wrap: break-word !important; word-break: normal !important; }
    .page_split > .abstract { margin: 0 !important; }
    .track { overflow: hidden !important; }
    @media (max-width: 520px) {
      h1 { font-size: 28px !important; }
      .page_more { padding: 18px !important; }
      .listen_next h2 { font-size: 21px !important; }
      .listen_next > div { gap: 12px !important; }
      .listen_next a { font-size: 13px !important; }
      main .listen_next .ln_back a { font-size: 15px !important; }
    }
    /* the player bar: placed by the page at the bottom of the visible screen */
    .docked_player { position: absolute !important; bottom: auto !important; top: var(--dock-top, 0px) !important; }`;

  const APP = "/records/app/";
  let f = null, doc = null;
  const onRecordsPage = () => !!document.querySelector("[data-records-page]");
  const mini = () => dock.classList.contains("mini");

  // the small bar's own controls (shown only while the player is small)
  dock.innerHTML = `<div class="records-dock-bar"><a href="/records/" class="records-dock-open">← Back to Records</a><button type="button" class="records-dock-close" aria-label="Stop the music and close the player">×</button></div>`;
  dock.querySelector(".records-dock-close").addEventListener("click", () => close());

  function close() {
    f?.remove(); f = null; doc = null;
    dock.classList.remove("mini", "active");
    document.body.classList.remove("has-mini-player");
  }

  const playing = () => { try { return [...doc.querySelectorAll("audio")].some((a) => !a.paused); } catch (_) { return false; } };

  function fit() {
    if (!f || !doc) return;
    const player = doc.querySelector(".docked_player");
    if (mini()) {
      f.style.height = (player ? player.offsetHeight : 0) + "px";
      doc.documentElement.style.setProperty("--dock-top", "0px");
      return;
    }
    // the height of the content itself (scrollHeight would never shrink below the frame's current height)
    const content = doc.querySelector(".layout") || doc.body;
    f.style.height = Math.ceil(content.getBoundingClientRect().bottom + doc.documentElement.scrollTop) + "px";
    placePlayer();
  }
  function placePlayer() {
    if (!f || !doc || mini()) return;
    const player = doc.querySelector(".docked_player");
    if (!player) return;
    const r = f.getBoundingClientRect();
    const bottom = Math.min(window.innerHeight - r.top, r.height); // lowest visible point inside the frame
    doc.documentElement.style.setProperty("--dock-top", Math.max(0, bottom - player.offsetHeight) + "px");
  }

  function create(src) {
    f = document.createElement("iframe");
    f.className = "records-frame";
    f.title = "Dirty Deal Audio records";
    f.allow = "autoplay; clipboard-write; fullscreen";
    f.setAttribute("scrolling", "no");
    f.src = src;
    f.addEventListener("load", onLoad);
    dock.append(f);
    dock.classList.add("active");
  }

  function onLoad() {
    try {
      doc = f.contentDocument;
      const fonts = doc.createElement("link"); fonts.rel = "stylesheet"; fonts.href = "/assets/css/fonts.css";
      const s = doc.createElement("style"); s.textContent = CSS;
      doc.head.append(fonts, s);
      // the album cover shown large uses the bigger versions Faircamp makes for its zoom view
      const thumb = doc.querySelector(".page_split > .cover a.image img"), zoom = doc.querySelector("#overlay img");
      if (thumb && zoom) { thumb.srcset = zoom.srcset; thumb.sizes = "680px"; }
      listenNext();
      // free downloads: the first time, the visitor leaves an email address (it joins the mailing list)
      doc.addEventListener("click", (e) => {
        const a = e.target.closest('a[href*="downloads/"]');
        if (!a || localStorage.getItem("dda-download-email")) return;
        e.preventDefault(); e.stopPropagation();
        askEmail(a.href);
      }, true);
      // release dates next to the artist, in the list and on the album page
      let dates = {};
      try { dates = JSON.parse(document.getElementById("records-dates")?.textContent || "{}"); } catch (_) {}
      const nice = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
      doc.querySelectorAll(".page_grid .release").forEach((r) => {
        const slug = (r.querySelector("a")?.getAttribute("href") || "").replace(/\/?index\.html$/, "").replace(/\/$/, "");
        if (dates[slug] && !r.querySelector(".dda_date")) {
          const d = doc.createElement("div"); d.className = "dda_date"; d.textContent = nice(dates[slug]);
          (r.querySelector(".release_artists") || r).after(d);
        }
      });
      const hereSlug = f.contentWindow.location.pathname.replace(/^\/records\/app\//, "").split("/")[0];
      const artistLine = doc.querySelector(".page_split .abstract .release_artists");
      if (artistLine && dates[hereSlug] && !doc.querySelector(".abstract .dda_date")) {
        const d = doc.createElement("div"); d.className = "dda_date"; d.textContent = "Released " + nice(dates[hereSlug]);
        artistLine.after(d);
      }
      // the player shows "Artist — Track" (Faircamp names the artist only on compilations)
      const albumArtist = doc.querySelector(".page_split .release_artists, .abstract .release_artists")?.textContent.trim();
      const tw = doc.querySelector(".docked_player .title_wrapper");
      if (tw) {
        const addArtist = () => {
          if (!tw.firstChild || tw.querySelector(".artists, .dda_artist") || !albumArtist) return;
          const s = doc.createElement("span"); s.className = "dda_artist"; s.textContent = albumArtist;
          tw.prepend(s);
        };
        new MutationObserver(addArtist).observe(tw, { childList: true });
        addArtist();
      }
      // "Copy link" copies this site's address of the album (/records/<album>/)
      doc.querySelectorAll("[data-copy][data-content]").forEach((b) => {
        const m = b.dataset.content.match(/^https:\/\/records\.dda\.lv\/(.*?)(?:index\.html)?$/);
        if (m) b.dataset.content = location.origin + "/records/" + m[1];
      });
      // links in album texts open outside the frame
      doc.querySelectorAll('a[href^="http"]').forEach((a) => { if (!a.href.startsWith(location.origin)) { a.target = "_blank"; a.rel = "noopener"; } });
      new ResizeObserver(fit).observe(doc.body);
      new MutationObserver(() => (mini() ? fit() : placePlayer())).observe(doc.body, { attributes: true, subtree: true, attributeFilter: ["class", "style", "hidden"] });
      fit();
      // keep the address bar in step, so a shared link opens the same album
      if (onRecordsPage() && !mini()) {
        const sub = f.contentWindow.location.pathname.replace(/^\/records\/app\/?/, "").replace(/index\.html$/, "");
        if (location.pathname + location.hash !== addressFor(sub)) history.replaceState(history.state, "", addressFor(sub));
        document.title = (sub ? (doc.querySelector("h1")?.textContent.trim() || "Records") + " — " : "Records — ") + "Dirty Deal Audio";
        if (sub) window.scrollTo({ top: 0 });
      }
    } catch (_) {}
  }

  // after the album text: "Listen next", the next three albums of the list
  function listenNext() {
    const more = doc.querySelector(".page_more");
    if (!more || !doc.querySelector(".page_split > .cover")) return;
    const here = f.contentWindow.location.pathname.replace(/^\/records\/app\//, "").replace(/index\.html$/, "");
    const d = doc;
    fetch(APP + "index.html").then((r) => r.text()).then((html) => {
      const list = [...new DOMParser().parseFromString(html, "text/html").querySelectorAll(".page_grid .release")].map((r) => {
        const links = r.querySelectorAll("a"), img = r.querySelector("img");
        const abs = (u) => APP + u;
        return { slug: links[0].getAttribute("href").replace(/index\.html$/, ""), title: links[1]?.textContent || "", artists: r.querySelector(".release_artists")?.textContent || "",
          src: abs(img.getAttribute("src")), srcset: img.getAttribute("srcset").split(",").map((s) => abs(s.trim())).join(", ") };
      });
      const i = list.findIndex((r) => r.slug === here);
      if (i < 0 || list.length < 2 || d !== doc) return;
      const next = [1, 2, 3].map((k) => list[(i + k) % list.length]).filter((r, k, all) => r.slug !== here && all.indexOf(r) === k);
      const box = d.createElement("section");
      box.className = "listen_next";
      box.innerHTML = "<h2>Listen next</h2><div>" + next.map((r) =>
        `<a href="${APP}${r.slug}index.html"><img src="${r.src}" srcset="${r.srcset}" sizes="220px" alt="" loading="lazy"><span class="ln_title">${r.title}</span><span class="ln_artists">${r.artists}</span></a>`).join("") +
        `</div><p class="ln_back"><a href="${APP}index.html">← Back to all albums</a></p>`;
      more.after(box);
      fit();
    }).catch(() => {});
  }

  // the email form shown before the first download
  function askEmail(href) {
    const box = document.createElement("div");
    box.className = "download-gate";
    box.innerHTML = `<form class="download-gate-card" novalidate>
      <h2>Free download</h2>
      <p>The music is free. Leave your email address and you will also get DDA news — not more than once a month. You can unsubscribe at any time.</p>
      <label class="visually-hidden" for="gate-email">Email address</label>
      <input id="gate-email" type="email" name="email" placeholder="name@website.com" required autocomplete="email">
      <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="hp">
      <div class="download-gate-buttons"><button class="button" type="submit">Download</button><button class="button secondary" type="button" data-close>Cancel</button></div>
      <p class="newsletter-note" aria-live="polite"></p>
    </form>`;
    const shut = () => box.remove();
    box.addEventListener("click", (e) => { if (e.target === box || e.target.closest("[data-close]")) shut(); });
    box.querySelector("form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = box.querySelector("#gate-email").value.trim(), note = box.querySelector(".newsletter-note");
      if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) { note.textContent = "Please check the email address."; return; }
      note.textContent = "One moment…";
      try {
        const res = await fetch("/newsletter/subscribe", { method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ email, source: "download", website: box.querySelector("[name=website]").value }) });
        const data = await res.json();
        if (!data.ok) { note.textContent = data.message || "Please check the email address."; return; }
      } catch (_) { /* no connection to the list: the download still goes ahead */ }
      localStorage.setItem("dda-download-email", email);
      shut();
      if (f) f.src = href; // the download page with the FLAC and MP3 files
    });
    document.body.append(box);
    box.querySelector("#gate-email").focus();
  }

  // ---------- Records page on / off ----------
  const albumOf = (loc) => {
    const p = loc.pathname.match(/^\/records\/(?!app\/)(.+\/)$/);
    return p ? p[1] : loc.hash.length > 1 ? loc.hash.slice(1) : "";
  };
  const addressFor = (sub) => "/records/" + sub;
  function enterRecords() {
    const sub = albumOf(location);
    const want = APP + sub;
    dock.classList.remove("mini");
    document.body.classList.remove("has-mini-player");
    if (!f) create(want);
    else if (sub) {
      try { if (f.contentWindow.location.pathname.replace(/index\.html$/, "") !== want) f.src = want; } catch (_) { f.src = want; }
    }
    else {
      // back on Records with an album open: show its address again
      try { const now = f.contentWindow.location.pathname.replace(/^\/records\/app\/?/, "").replace(/index\.html$/, ""); if (now) history.replaceState(history.state, "", addressFor(now)); } catch (_) {}
    }
    requestAnimationFrame(fit);
  }
  function leaveRecords() {
    if (!f) return;
    if (playing()) {
      dock.classList.add("mini");
      document.body.classList.add("has-mini-player");
      fit();
    } else close();
  }

  window.addEventListener("scroll", placePlayer, { passive: true });
  window.addEventListener("resize", fit);
  // a changed address (#another-album/) opens that album
  window.addEventListener("hashchange", () => { if (onRecordsPage()) enterRecords(); });

  // ---------- in-site page changes ----------
  const main = () => document.getElementById("main");
  const skip = (url, a) =>
    url.origin !== location.origin || a.target || a.hasAttribute("download") ||
    /^\/(admin|newsletter|records\/app|tools\/apps|preview)\b/.test(url.pathname) ||
    /\.(?!html?$)[a-z0-9]{2,5}$/i.test(url.pathname) || /_feed$|\/feed\b|\/rss\b/.test(url.pathname);

  async function go(href, push) {
    const url = new URL(href, location.href);
    // only the #part changed on the same page: let the browser do it
    if (url.pathname === location.pathname && url.search === location.search && url.hash && push) {
      if (onRecordsPage()) { history.pushState(null, "", url.href); enterRecords(); return; }
      location.hash = url.hash; return;
    }
    // on Records, other Records addresses only change the album in the frame ("Records" = the list)
    if (onRecordsPage() && f && url.pathname.startsWith("/records/") && !url.pathname.startsWith(APP)) {
      const sub = albumOf(url);
      if (push) history.pushState(null, "", addressFor(sub));
      f.src = APP + sub; window.scrollTo({ top: 0 }); return;
    }
    let res, html;
    try {
      res = await fetch(url.href, { credentials: "same-origin" });
      if (!res.ok || !(res.headers.get("content-type") || "").includes("text/html")) throw 0;
      html = await res.text();
    } catch (_) { location.href = url.href; return; }
    const next = new DOMParser().parseFromString(html, "text/html");
    const newMain = next.getElementById("main");
    if (!newMain || !next.getElementById("records-dock")) { location.href = url.href; return; }
    const wasRecords = onRecordsPage();
    if (push) {
      history.replaceState({ ...(history.state || {}), y: window.scrollY }, "");
      history.pushState({ y: 0 }, "", res.redirected ? res.url : url.href);
    }
    document.title = next.title;
    const desc = next.querySelector('meta[name="description"]'), here = document.querySelector('meta[name="description"]');
    if (desc && here) here.content = desc.content;
    document.body.className = next.body.className + (document.body.classList.contains("has-mini-player") ? " has-mini-player" : "");
    const fresh = document.importNode(newMain, true);
    main().replaceWith(fresh);
    // scripts in the new content (calculator, forms) run as on a normal page load
    fresh.querySelectorAll("script").forEach((old) => {
      const s = document.createElement("script");
      for (const at of old.attributes) s.setAttribute(at.name, at.value);
      s.textContent = old.textContent;
      old.replaceWith(s);
    });
    document.querySelectorAll(".site-nav-link").forEach((a) => {
      if (new URL(a.href).pathname === location.pathname) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    if (onRecordsPage()) enterRecords(); else if (wasRecords) leaveRecords();
    document.dispatchEvent(new Event("dda:page"));
    const y = push ? 0 : (history.state && history.state.y) || 0;
    if (location.hash && push) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
    else window.scrollTo({ top: y });
  }

  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest("a[href]");
    if (!a) return;
    const url = new URL(a.href, location.href);
    if (skip(url, a)) return;
    e.preventDefault();
    go(url.href, true);
  });
  window.addEventListener("popstate", () => {
    if (onRecordsPage() && location.pathname.startsWith("/records/")) {
      const sub = albumOf(location);
      try { if (f && f.contentWindow.location.pathname.replace(/index\.html$/, "") !== APP + sub) f.src = APP + sub; } catch (_) {}
      if (!f) enterRecords();
      return;
    }
    go(location.href, false);
  });
  history.scrollRestoration = "manual";

  if (onRecordsPage()) enterRecords();
})();
