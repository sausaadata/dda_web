// DDA HQ admin: "visual" field type for Sveltia CMS.
// Edits a page's or post's HTML directly, shown with the site's own look (fonts, cards, colours),
// so Pika's markup (cards, galleries, highlights, videos) stays exactly as it is.
// Toolbar: text styles, headings, card, lists, link, text colour, background colour, pictures,
// gallery, video, line, undo/redo and an HTML view. Works with a mouse and on a phone.
(() => {
  if (!window.CMS || !window.createClass || !window.h) return;
  const h = window.h;

  const COLORS = ["red", "orange", "yellow", "green", "blue", "purple"];
  // the same colours as in the site's style.css
  const SWATCH = { red: "#f66151", orange: "#ffa348", yellow: "#f8e45c", green: "#8ff0a4", blue: "#99c1f1", purple: "#dc8add" };
  const BG = { red: "rgb(129,24,26)", orange: "rgb(126,42,12)", yellow: "rgb(113,84,18)", green: "rgb(14,84,44)", blue: "rgb(28,57,142)", purple: "rgb(89,22,139)" };
  // execCommand("foreColor") marks the selection with these placeholder colours; they are turned
  // into the site's colour classes (text-color-* and highlight-bg-*) right after.
  const MARK = { text: "#fe00", bg: "#fd00" };
  const markColor = (kind, i) => MARK[kind] + String(i).padStart(2, "0"); // i = 0 means "no colour"

  const STYLE = `
    html { background: #000; }
    body { margin: 0; padding: 18px 18px 60px; min-height: 300px; }
    body > * { max-width: 680px; margin-left: auto; margin-right: auto; }
    body:focus { outline: none; }
    action-text-attachment, [data-youtube-video], [data-vimeo-video], [data-peertube-video], [data-pixelfed-post], [data-mastodon-post], iframe, .attachment-gallery { cursor: pointer; }
    .ve-selected { outline: 3px solid #62a0ea; outline-offset: 2px; }
    iframe { pointer-events: none; }`;


  // A link → the HTML that shows it on the page.
  function embedFor(u) {
    const frame = (kind, src, extra = "") => `<div ${kind}=""><iframe src="${src}" width="640" height="360" allowfullscreen="true" allow="autoplay; fullscreen; picture-in-picture" loading="lazy"${extra}></iframe></div>`;
    let m;
    if ((m = u.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/))) return frame("data-youtube-video", `https://www.youtube-nocookie.com/embed/${m[1]}`);
    if ((m = u.match(/vimeo\.com\/(?:video\/)?(\d+)/))) return frame("data-vimeo-video", `https://player.vimeo.com/video/${m[1]}`);
    // Pixelfed post: https://server/p/<user>/<id>
    if ((m = u.match(/^(https:\/\/[^/]+)\/p\/([\w.-]+)\/(\d+)/)))
      return `<div data-pixelfed-post=""><iframe src="${m[1]}/p/${m[2]}/${m[3]}/embed?caption=true&likes=false&layout=full" class="pixelfed__embed" width="400" height="640" allowfullscreen="true" loading="lazy"></iframe><script async defer src="${m[1]}/embed.js"></script></div>`;
    // Mastodon post: https://server/@<user>/<id>
    if ((m = u.match(/^(https:\/\/[^/]+)\/@([\w.-]+(?:@[\w.-]+)?)\/(\d+)/)))
      return `<div data-mastodon-post=""><iframe src="${m[1]}/@${m[2]}/${m[3]}/embed" class="mastodon-embed" width="400" height="480" allowfullscreen="true" loading="lazy"></iframe><script async src="${m[1]}/embed.js"></script></div>`;
    // PeerTube video: https://server/w/<id>, /videos/watch/<id> or /videos/embed/<id>
    if ((m = u.match(/^(https:\/\/[^/]+)\/(?:w|videos\/watch|videos\/embed)\/([\w-]+)/)))
      return frame("data-peertube-video", `${m[1]}/videos/embed/${m[2]}`, ' sandbox="allow-same-origin allow-scripts allow-popups allow-forms"');
    return "";
  }

  const cmd = (doc, name, arg) => { doc.execCommand("styleWithCSS", false, false); doc.execCommand(name, false, arg); };

  // Pasted text keeps only simple formatting; everything else becomes plain text.
  const KEEP = { P: [], H1: [], H2: [], H3: [], STRONG: [], B: [], EM: [], I: [], U: [], S: [], DEL: [], A: ["href"], UL: [], OL: [], LI: [], BR: [], BLOCKQUOTE: [], IMG: ["src", "alt"] };
  function cleanPaste(html) {
    const d = new DOMParser().parseFromString(html, "text/html");
    const walk = (node) => {
      for (const el of [...node.children]) {
        walk(el);
        if (KEEP[el.tagName]) { for (const a of [...el.attributes]) if (!KEEP[el.tagName].includes(a.name)) el.removeAttribute(a.name); }
        else el.replaceWith(...el.childNodes);
      }
    };
    walk(d.body);
    return d.body.innerHTML;
  }

  const Control = window.createClass({
    componentDidMount() {
      const root = this.root;
      root.innerHTML = "";
      root.className = "ve";
      root.insertAdjacentHTML("beforeend", `<style>
        .ve { border: 1px solid rgba(128,128,128,.4); border-radius: 8px; overflow: hidden; background: #000; }
        .ve-bar { position: sticky; top: 0; z-index: 5; display: flex; flex-wrap: wrap; gap: 4px; padding: 6px; background: #1d1d1d; border-bottom: 1px solid #333; }
        .ve-bar button { min-width: 36px; height: 36px; padding: 0 8px; border: 0; border-radius: 6px; background: #2e2e2e; color: #eee; font: 600 14px/1 system-ui, sans-serif; cursor: pointer; }
        .ve-bar button:hover, .ve-bar button.on { background: #62a0ea; color: #000; }
        .ve-sep { width: 1px; background: #444; margin: 4px 2px; }
        .ve-pop { position: absolute; z-index: 10; display: flex; flex-wrap: wrap; gap: 6px; max-width: 300px; padding: 8px; background: #1d1d1d; border: 1px solid #444; border-radius: 8px; box-shadow: 0 6px 24px rgba(0,0,0,.5); }
        .ve-pop button { height: 34px; padding: 0 10px; border: 0; border-radius: 6px; background: #2e2e2e; color: #eee; font: 14px system-ui, sans-serif; cursor: pointer; }
        .ve-pop button.sw { width: 34px; padding: 0; border: 2px solid #000; }
        .ve-pop .ve-title { width: 100%; color: #aaa; font: 12px system-ui, sans-serif; }
        .ve-frame { display: block; width: 100%; border: 0; min-height: 320px; }
        .ve-src { display: none; width: 100%; min-height: 420px; box-sizing: border-box; border: 0; padding: 12px; background: #111; color: #ddd; font: 13px/1.5 ui-monospace, monospace; }
        .ve.source .ve-src { display: block; } .ve.source .ve-frame { display: none; }
        .ve.source .ve-bar button:not([data-a=source]) { opacity: .35; pointer-events: none; }
      </style>`);
      const bar = document.createElement("div");
      bar.className = "ve-bar";
      const B = (a, label, title) => `<button type="button" data-a="${a}" title="${title}" aria-label="${title}">${label}</button>`;
      bar.innerHTML = [
        B("bold", "<b>B</b>", "Bold"), B("italic", "<i>I</i>", "Italic"), B("underline", "<u>U</u>", "Underline"), B("strike", "<s>S</s>", "Strikethrough"),
        '<span class="ve-sep"></span>',
        B("color", '<span style="color:#ffa348">A</span>', "Text colour"), B("bg", '<span style="background:#81181a;padding:0 4px">A</span>', "Text background colour"),
        '<span class="ve-sep"></span>',
        B("h1", "H1", "Big heading"), B("h2", "H2", "Heading"), B("h3", "H3", "Small heading"), B("p", "¶", "Normal text"),
        B("card", "▭", "Card (box) and its colour"), B("ul", "•", "Bullet list"), B("ol", "1.", "Numbered list"),
        '<span class="ve-sep"></span>',
        B("link", "🔗", "Link"), B("unlink", "<s>🔗</s>", "Remove link"), B("image", "🖼", "Picture"), B("gallery", "▦", "Gallery (several pictures)"),
        B("video", "▶", "Video or post (YouTube, Vimeo, PeerTube, Pixelfed, Mastodon)"), B("hr", "—", "Dividing line"),
        '<span class="ve-sep"></span>',
        B("clear", "⌫A", "Remove text formatting"), B("undo", "↶", "Undo"), B("redo", "↷", "Redo"), B("source", "&lt;/&gt;", "Edit the HTML"),
      ].join("");
      const frame = document.createElement("iframe");
      frame.className = "ve-frame";
      frame.title = "Text";
      const src = document.createElement("textarea");
      src.className = "ve-src";
      src.spellcheck = false;
      root.append(bar, frame, src);
      this.bar = bar; this.frame = frame; this.src = src;

      frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8">
        <link rel="stylesheet" href="${location.origin}/assets/css/fonts.css"><link rel="stylesheet" href="${location.origin}/assets/css/style.css">
        <style>${STYLE}</style></head><body class="trix-content" contenteditable="true"></body></html>`;
      frame.addEventListener("load", () => this.ready());

      bar.addEventListener("mousedown", (e) => { if (e.target.closest("button")) e.preventDefault(); }); // keep the text selection
      bar.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) this.action(b.dataset.a, b); });
      src.addEventListener("input", () => this.emit(src.value));
    },

    ready() {
      const doc = this.frame.contentDocument;
      this.doc = doc;
      doc.execCommand("defaultParagraphSeparator", false, "p");
      this.load(this.props.value || "");
      const body = doc.body;
      body.addEventListener("input", () => this.changed());
      body.addEventListener("paste", (e) => {
        const html = e.clipboardData.getData("text/html");
        if (!html) return;
        e.preventDefault();
        cmd(doc, "insertHTML", cleanPaste(html));
      });
      body.addEventListener("click", (e) => {
        const block = e.target.closest("action-text-attachment, [data-youtube-video], [data-vimeo-video], [data-peertube-video], [data-pixelfed-post], [data-mastodon-post], body > iframe, figure");
        this.closePop();
        if (block && body.contains(block)) { e.preventDefault(); this.blockMenu(block.closest("action-text-attachment") || block); }
      });
      new ResizeObserver(() => this.fit()).observe(doc.documentElement);
      this.fit();
    },

    fit() { if (this.doc) this.frame.style.height = this.doc.documentElement.scrollHeight + "px"; },

    // pictures and videos are moved and removed as whole blocks (their inner code is not typed into)
    protect() {
      for (const el of this.doc.body.querySelectorAll("action-text-attachment, [data-youtube-video], [data-vimeo-video], [data-peertube-video], [data-pixelfed-post], [data-mastodon-post], iframe, script"))
        el.setAttribute("contenteditable", "false");
    },

    load(html) {
      this.last = html;
      this.doc.body.innerHTML = html;
      this.protect();
      this.fit();
    },

    componentDidUpdate() {
      const v = this.props.value || "";
      if (this.doc && v !== this.last) { this.load(v); if (this.root.classList.contains("source")) this.src.value = v; }
    },

    // the HTML as saved: placeholder colours become the site's classes; editor-only attributes go
    serialize() {
      const body = this.doc.body.cloneNode(true);
      for (const f of body.querySelectorAll("font[color]")) {
        const c = f.getAttribute("color").toLowerCase();
        const kind = c.startsWith(MARK.text) ? "text" : c.startsWith(MARK.bg) ? "bg" : null;
        if (!kind) { f.replaceWith(...f.childNodes); continue; }
        const i = Number(c.slice(5));
        // colours of the same kind inside the marked text are replaced by the new one
        for (const old of f.querySelectorAll(kind === "text" ? "span[class^=text-color-]" : "mark[class^=highlight-bg-]")) old.replaceWith(...old.childNodes);
        if (!i) { f.replaceWith(...f.childNodes); continue; }
        const el = this.doc.createElement(kind === "text" ? "span" : "mark");
        el.className = (kind === "text" ? "text-color-" : "highlight-bg-") + COLORS[i - 1];
        el.append(...f.childNodes);
        f.replaceWith(el);
      }
      for (const el of body.querySelectorAll("[contenteditable]")) el.removeAttribute("contenteditable");
      for (const el of body.querySelectorAll(".ve-selected")) { el.classList.remove("ve-selected"); if (!el.classList.length) el.removeAttribute("class"); }
      for (const el of body.querySelectorAll("span:not([class]), font")) el.replaceWith(...el.childNodes);
      for (const el of body.querySelectorAll("[style]")) {
        // keep the picture-row ratios; drop styles a browser adds while typing
        const keep = (el.getAttribute("style").match(/--ar:\s*[\d.]+/) || [])[0];
        if (keep) el.setAttribute("style", keep); else el.removeAttribute("style");
      }
      return body.innerHTML.replace(/\n{3,}/g, "\n\n").trim() + "\n";
    },

    changed() {
      clearTimeout(this.t);
      this.t = setTimeout(() => {
        const html = this.serialize();
        // apply the colour classes in the editor as well, so the text shows its real colour
        if (this.doc.body.querySelector("font[color]")) this.applyColors();
        this.emit(html);
      }, 250);
    },

    applyColors() {
      const sel = this.doc.getSelection();
      const html = this.serialize();
      this.doc.body.innerHTML = html;
      this.protect();
      sel.removeAllRanges();
    },

    emit(html) {
      if (html === this.last) return;
      this.last = html;
      this.props.onChange(html);
    },

    closePop() { this.pop?.remove(); this.pop = null; this.doc?.querySelectorAll(".ve-selected").forEach((e) => e.classList.remove("ve-selected")); },

    popup(anchor, title, items) {
      this.closePop();
      const pop = document.createElement("div");
      pop.className = "ve-pop";
      pop.innerHTML = `<span class="ve-title">${title}</span>`;
      for (const it of items) {
        const b = document.createElement("button");
        b.type = "button";
        if (it.swatch) { b.className = "sw"; b.style.background = it.swatch; b.title = b.ariaLabel = it.label; }
        else b.textContent = it.label;
        b.addEventListener("mousedown", (e) => e.preventDefault());
        b.addEventListener("click", () => { this.closePop(); it.run(); });
        pop.append(b);
      }
      const r = anchor.getBoundingClientRect(), base = this.root.getBoundingClientRect();
      pop.style.left = Math.max(0, Math.min(r.left - base.left, base.width - 310)) + "px";
      pop.style.top = r.bottom - base.top + 4 + "px";
      this.root.style.position = "relative";
      this.root.append(pop);
      this.pop = pop;
      setTimeout(() => document.addEventListener("click", (e) => { if (this.pop && !this.pop.contains(e.target)) this.closePop(); }, { once: true }), 0);
    },

    // the top-level blocks the selection touches
    selectedBlocks() {
      const body = this.doc.body, sel = this.doc.getSelection();
      if (!sel.rangeCount) return [];
      const range = sel.getRangeAt(0);
      const top = (n) => { while (n && n.parentNode !== body) n = n.parentNode; return n; };
      const a = top(range.startContainer), b = top(range.endContainer);
      if (!a) return [];
      const list = [a];
      for (let n = a; n !== b && n.nextSibling; ) { n = n.nextSibling; list.push(n); }
      return list;
    },

    // the card (grey box, "blockquote"): on, off, or in a colour
    cardMenu(btn) {
      const sel = this.doc.getSelection();
      const node = sel.rangeCount && sel.anchorNode ? (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentNode) : null;
      const inCard = node && node.closest && node.closest("blockquote");
      const blocks = inCard ? [] : this.selectedBlocks();
      if (!inCard && !blocks.length) { alert("First click into the text that should be in a card."); return; }
      const paint = (color) => {
        let card = inCard;
        if (!card) {
          card = this.doc.createElement("blockquote");
          blocks[0].before(card);
          card.append(...blocks);
        }
        card.classList.remove(...COLORS.map((c) => "card-" + c));
        if (color) card.classList.add("card-" + color);
        if (!card.classList.length) card.removeAttribute("class");
        this.changed();
      };
      const items = [{ label: "grey", swatch: "#2a2a2a", run: () => paint("") }]
        .concat(COLORS.map((c) => ({ label: c, swatch: BG[c], run: () => paint(c) })));
      if (inCard) items.push({ label: "No card", run: () => { inCard.replaceWith(...inCard.childNodes); this.changed(); } });
      this.popup(btn, inCard ? "Card colour" : "Put in a card", items);
    },

    async pick(multiple) {
      if (!this.props.pickFile) { const u = prompt("Picture address (URL):"); return u ? [u] : []; }
      try {
        const res = await this.props.pickFile({ kind: "image", multiple });
        if (!res) return [];
        return (Array.isArray(res) ? res : [res]).map((f) => (typeof f === "string" ? f : f.url || f.value || f.path || f.src)).filter(Boolean);
      } catch (e) { alert("The picture could not be added: " + e.message); return []; }
    },

    size(url) {
      return new Promise((ok) => { const i = new Image(); i.onload = () => ok([i.naturalWidth, i.naturalHeight]); i.onerror = () => ok([1200, 800]); i.src = url; });
    },

    async attachmentHTML(url) {
      const [w, hgt] = await this.size(url);
      const ar = (w / hgt).toFixed(4);
      return `<action-text-attachment presentation="gallery" style="--ar:${ar}"><figure class="attachment attachment--preview" style="--ar:${ar}"><img src="${url}" width="${w}" height="${hgt}" alt="" loading="lazy" decoding="async"></figure></action-text-attachment>`;
    },

    insertBlock(html) {
      this.doc.body.focus();
      const blocks = this.selectedBlocks();
      const holder = this.doc.createElement("div");
      holder.innerHTML = html;
      const nodes = [...holder.childNodes];
      if (blocks.length) blocks[blocks.length - 1].after(...nodes);
      else this.doc.body.append(...nodes);
      this.protect();
      this.changed();
    },

    blockMenu(block) {
      block.classList.add("ve-selected");
      const gallery = block.closest(".attachment-gallery");
      const img = block.querySelector("img");
      const items = [];
      if (img) {
        items.push({ label: "Change picture", run: async () => {
          const [u] = await this.pick(false); if (!u) return;
          const [w, hgt] = await this.size(u);
          img.src = u; img.removeAttribute("srcset"); img.removeAttribute("sizes"); img.width = w; img.height = hgt;
          this.changed();
        } });
        items.push({ label: "Caption", run: () => {
          const fig = block.querySelector("figure") || block;
          let cap = fig.querySelector("figcaption");
          const t = prompt("Caption (empty = none):", cap ? cap.textContent.trim() : "");
          if (t === null) return;
          if (!t) cap?.remove();
          else { if (!cap) { cap = this.doc.createElement("figcaption"); cap.className = "attachment__caption"; fig.append(cap); } cap.textContent = t; }
          this.changed();
        } });
        items.push({ label: "Link", run: () => {
          const a = img.closest("a");
          const u = prompt("Open this address when the picture is clicked (empty = none):", a ? a.getAttribute("href") : "");
          if (u === null) return;
          if (!u && a) a.replaceWith(...a.childNodes);
          else if (u && a) a.setAttribute("href", u);
          else if (u) { const l = this.doc.createElement("a"); l.href = u; img.replaceWith(l); l.append(img); }
          this.changed();
        } });
        items.push({ label: "Description (alt)", run: () => { const t = prompt("Short description for screen readers:", img.alt); if (t !== null) { img.alt = t; this.changed(); } } });
      }
      if (gallery) items.push({ label: "Add pictures to gallery", run: async () => {
        for (const u of await this.pick(true)) gallery.insertAdjacentHTML("beforeend", await this.attachmentHTML(u));
        gallery.querySelectorAll(".attachment-gallery__row-end").forEach((e) => e.remove());
        this.protect(); this.changed();
      } });
      const unit = gallery && gallery.querySelectorAll("action-text-attachment").length > 1 ? block : gallery || block;
      items.push({ label: "Move up", run: () => { const p = unit.previousElementSibling; if (p) { p.before(unit); this.changed(); } } });
      items.push({ label: "Move down", run: () => { const n = unit.nextElementSibling; if (n) { n.after(unit); this.changed(); } } });
      items.push({ label: unit === block ? "Remove" : "Remove picture", run: () => { block.remove(); if (gallery && !gallery.querySelector("img")) gallery.remove(); this.changed(); } });
      if (gallery && unit === block) items.push({ label: "Remove whole gallery", run: () => { gallery.remove(); this.changed(); } });
      this.popup(block, img ? "Picture" : "Video / embed", items);
    },

    async action(a, btn) {
      const doc = this.doc;
      if (!doc) return;
      if (a === "source") {
        const on = this.root.classList.toggle("source");
        btn.classList.toggle("on", on);
        if (on) this.src.value = this.serialize();
        else { this.load(this.src.value); this.emit(this.serialize()); }
        return;
      }
      doc.body.focus();
      const simple = { bold: "bold", italic: "italic", underline: "underline", strike: "strikeThrough", ul: "insertUnorderedList", ol: "insertOrderedList", unlink: "unlink", clear: "removeFormat", undo: "undo", redo: "redo", hr: "insertHorizontalRule" };
      if (simple[a]) { cmd(doc, simple[a]); if (a === "clear") cmd(doc, "foreColor", markColor("text", 0)); this.changed(); return; }
      if (["h1", "h2", "h3", "p"].includes(a)) { cmd(doc, "formatBlock", `<${a}>`); this.changed(); return; }
      if (a === "card") return this.cardMenu(btn);
      if (a === "color" || a === "bg") {
        const kind = a === "color" ? "text" : "bg";
        const sel = doc.getSelection();
        if (!sel.rangeCount || sel.isCollapsed) { alert("First select the text to colour."); return; }
        const range = sel.getRangeAt(0).cloneRange();
        const items = COLORS.map((c, i) => ({ label: c, swatch: kind === "text" ? SWATCH[c] : BG[c], run: () => { sel.removeAllRanges(); sel.addRange(range); cmd(doc, "foreColor", markColor(kind, i + 1)); this.changed(); } }));
        items.push({ label: "No colour", run: () => { sel.removeAllRanges(); sel.addRange(range); cmd(doc, "foreColor", markColor(kind, 0)); this.changed(); } });
        this.popup(btn, kind === "text" ? "Text colour" : "Background colour", items);
        return;
      }
      if (a === "link") {
        const sel = doc.getSelection();
        if (!sel.rangeCount || sel.isCollapsed) { alert("First select the text that should become a link."); return; }
        const range = sel.getRangeAt(0).cloneRange();
        const u = prompt("Link address (https://… or /page/):", "https://");
        if (!u || u === "https://") return;
        sel.removeAllRanges(); sel.addRange(range);
        cmd(doc, "createLink", u.trim());
        this.changed();
        return;
      }
      if (a === "image") { const [u] = await this.pick(false); if (u) this.insertBlock(await this.attachmentHTML(u)); return; }
      if (a === "gallery") {
        const urls = await this.pick(true);
        if (!urls.length) return;
        const parts = await Promise.all(urls.map((u) => this.attachmentHTML(u)));
        this.insertBlock(`<div class="attachment-gallery attachment-gallery--${urls.length}">${parts.join("")}</div>`);
        return;
      }
      if (a === "video") {
        const u = (prompt("Link to a video or post (YouTube, Vimeo, PeerTube, Pixelfed or Mastodon):") || "").trim();
        if (!u) return;
        const html = embedFor(u);
        if (!html) { alert("That is not a YouTube, Vimeo, PeerTube, Pixelfed or Mastodon link."); return; }
        this.insertBlock(html);
      }
    },

    render() { return h("div", { ref: (el) => { this.root = el; } }); },
  });

  const Preview = window.createClass({
    render() { return h("div", { className: "trix-content", dangerouslySetInnerHTML: { __html: this.props.value || "" } }); },
  });

  CMS.registerWidget("visual", Control, Preview);
})();
