function clearPreviewInlineStyles() {
  document.querySelectorAll(".cert-preview").forEach((element) => {
    element.style.visibility = "";
    element.style.opacity = "";
  });
}

function syncPreviewState() {
  const previewOpen = window.location.hash.startsWith("#cert-");
  document.body.style.overflow = previewOpen ? "hidden" : "";
  if (previewOpen) clearPreviewInlineStyles();
}

window.addEventListener("hashchange", syncPreviewState);
syncPreviewState();

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (!window.location.hash.startsWith("#cert-")) return;

  const target = document.querySelector(".cert-preview:target");
  if (target) {
    target.style.visibility = "hidden";
    target.style.opacity = "0";
  }

  window.history.pushState(
    null,
    "",
    `${window.location.pathname}${window.location.search}`,
  );
  syncPreviewState();
});
