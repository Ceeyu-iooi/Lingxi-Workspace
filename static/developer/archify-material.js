// Optional Lingxi adapter, independent of the generated Archify viewer.
(function () {
  const root = document.documentElement,
    options = new Set(["classic", "brutalist", "glass", "bento"]);
  function apply(material, theme) {
    if (options.has(material)) root.dataset.lingxiMaterial = material;
    if (theme === "dark" || theme === "light") root.dataset.theme = theme;
  }
  const params = new URLSearchParams(location.search);
  apply(params.get("material"), params.get("theme"));
  window.addEventListener("message", (event) => {
    if (
      parent === window ||
      event.source !== parent ||
      event.data?.type !== "lingxi:diagram-appearance"
    )
      return;
    apply(event.data.material, event.data.theme);
  });
})();
