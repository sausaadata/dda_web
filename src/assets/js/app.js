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

// Click an image in a post to see it large (uses Pika's full-size link when there is one).
document.addEventListener("click", (e) => {
  const img = e.target.closest(".trix-content figure img");
  if (!img || img.closest("a")) return;
  const layer = document.createElement("div");
  layer.className = "zoom";
  layer.setAttribute("role", "dialog");
  layer.setAttribute("aria-label", "Image, click or press Escape to close");
  const big = document.createElement("img");
  big.src = img.dataset.zoomSrc || img.currentSrc || img.src;
  big.alt = img.alt || "";
  layer.append(big);
  const close = () => { layer.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (k) => { if (k.key === "Escape") close(); };
  layer.addEventListener("click", close);
  document.addEventListener("keydown", onKey);
  document.body.append(layer);
});

// Newsletter: until the new mailing-list service is set up, a sign-up opens an email to DDA.
document.querySelectorAll("form[data-newsletter]").forEach((form) => {
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const email = form.querySelector("input[type=email]").value.trim();
    const subject = encodeURIComponent("Newsletter sign-up");
    const body = encodeURIComponent(`Please add ${email} to the DDA mailing list.`);
    window.location.href = `mailto:kristaps@dda.lv?subject=${subject}&body=${body}`;
  });
});
