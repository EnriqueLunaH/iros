const themeButton = document.querySelector("#theme-toggle");
themeButton?.addEventListener("click", () => {
  const enabled = document.documentElement.toggleAttribute("data-dark");
  themeButton.setAttribute("aria-pressed", String(enabled));
});

if ("serviceWorker" in navigator && location.protocol === "https:") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch(() => {});
  });
}
