(function () {
  const reduced =
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function ready() {
    document.body.classList.add("page-ready");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      requestAnimationFrame(ready);
    });
  } else {
    requestAnimationFrame(ready);
  }

  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[data-page-nav]");
    if (!link) return;
    const href = link.getAttribute("href");
    if (!href || href.startsWith("#") || link.target === "_blank") return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (reduced) return;
    if (document.body.classList.contains("page-leave")) return;
    event.preventDefault();
    document.body.classList.remove("page-ready");
    document.body.classList.add("page-leave");
    window.setTimeout(() => {
      window.location.href = href;
    }, 120);
  });
})();
