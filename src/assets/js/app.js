// DDA HQ web app — small client script: offline support, image zoom, newsletter fallback.

// Register the service worker, so the app can be installed and opened offline.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}

// Show a small note while the device is offline.
const offlineNote = document.querySelector(".offline-note");
const updateOnline = () => { if (offlineNote) offlineNote.hidden = navigator.onLine; };
window.addEventListener("online", updateOnline);
window.addEventListener("offline", updateOnline);
updateOnline();

// Photo viewer: click a photo in a post or page to see it large, then go through all photos of that
// gallery (or of the whole post when the photo is not in a gallery) with the arrows, arrow keys or a swipe.
(() => {
  let photos = [], index = 0, layer = null, touchX = null;
  const big = (img) => img.dataset.zoomSrc || img.getAttribute("src") || img.currentSrc;
  const caption = (img) => { const c = img.closest("figure")?.querySelector("figcaption"); return c ? c.textContent.trim() : (img.alt || ""); };

  function show(i) {
    index = (i + photos.length) % photos.length;
    const img = photos[index];
    layer.querySelector(".viewer-img").src = big(img);
    layer.querySelector(".viewer-img").alt = img.alt || "";
    layer.querySelector(".viewer-caption").textContent = caption(img);
    layer.querySelector(".viewer-count").textContent = photos.length > 1 ? `${index + 1} / ${photos.length}` : "";
    // load the neighbours ahead, so the next photo appears at once
    for (const d of [1, -1]) { const n = photos[(index + d + photos.length) % photos.length]; if (n) new Image().src = big(n); }
  }
  function close() { layer?.remove(); layer = null; document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; }
  function onKey(e) {
    if (e.key === "Escape") close();
    else if (e.key === "ArrowRight") show(index + 1);
    else if (e.key === "ArrowLeft") show(index - 1);
  }
  function open(list, start) {
    photos = list;
    layer = document.createElement("div");
    layer.className = "viewer";
    layer.setAttribute("role", "dialog");
    layer.setAttribute("aria-label", "Photo viewer");
    layer.innerHTML = `<img class="viewer-img" alt="">
      <button class="viewer-btn viewer-prev" aria-label="Previous photo">‹</button>
      <button class="viewer-btn viewer-next" aria-label="Next photo">›</button>
      <button class="viewer-btn viewer-close" aria-label="Close">×</button>
      <div class="viewer-bar"><span class="viewer-caption"></span><span class="viewer-count"></span></div>`;
    if (list.length < 2) layer.querySelectorAll(".viewer-prev, .viewer-next").forEach((b) => b.remove());
    layer.addEventListener("click", (e) => {
      if (e.target.closest(".viewer-prev")) show(index - 1);
      else if (e.target.closest(".viewer-next")) show(index + 1);
      else if (e.target.closest(".viewer-close") || e.target === layer) close();
    });
    layer.addEventListener("touchstart", (e) => { touchX = e.touches[0].clientX; }, { passive: true });
    layer.addEventListener("touchend", (e) => {
      if (touchX === null) return;
      const dx = e.changedTouches[0].clientX - touchX; touchX = null;
      if (Math.abs(dx) > 40) show(index + (dx < 0 ? 1 : -1));
    });
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    document.body.append(layer);
    show(start);
    layer.querySelector(".viewer-close").focus();
  }
  document.addEventListener("click", (e) => {
    const img = e.target.closest(".trix-content img");
    if (!img || img.closest("a") || img.closest(".footer-links")) return;
    e.preventDefault();
    const scope = img.closest(".attachment-gallery, .photo-grid") || img.closest(".trix-content");
    const list = [...scope.querySelectorAll("img")].filter((i) => !i.closest("a") && (i.naturalWidth || i.width) > 120);
    open(list.length ? list : [img], Math.max(0, list.indexOf(img)));
  });
})();

// Newsletter: sign-ups go to DDA's own mailing list (the site's Worker, /newsletter/subscribe),
// which sends a confirmation email.
document.addEventListener("submit", async (e) => {
    const form = e.target.closest("form[data-newsletter]");
    if (!form) return;
    e.preventDefault();
    const btn = form.querySelector("button");
    let note = form.parentElement.querySelector(".newsletter-note");
    if (!note) { note = document.createElement("p"); note.className = "newsletter-note"; form.after(note); }
    btn.disabled = true;
    note.textContent = "Sending…";
    try {
      const res = await fetch("/newsletter/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: form.querySelector("input[type=email]").value.trim(), website: form.querySelector("[name=website]")?.value || "" }),
      });
      const data = await res.json();
      note.textContent = data.message || (data.ok ? "Thank you!" : "Something went wrong, please try again.");
      if (data.ok) form.reset();
    } catch (_) {
      note.textContent = "No connection — please try again later.";
    }
    btn.disabled = false;
});
