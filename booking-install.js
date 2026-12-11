(() => {
  const panel = document.getElementById("booking-install");
  const button = document.getElementById("booking-install-button");
  const guide = document.getElementById("booking-install-guide");
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const mobile = ios || /Android/.test(navigator.userAgent);
  const standalone = matchMedia("(display-mode: standalone)");
  let pendingPrompt;
  let installed = false;

  function refresh() {
    panel.hidden = installed || standalone.matches || navigator.standalone || !(mobile || pendingPrompt);
  }
  function showGuide(visible) {
    guide.hidden = !visible;
    button.setAttribute("aria-expanded", String(visible));
  }
  guide.textContent = ios
    ? "في Safari اضغط مشاركة، ثم «إضافة إلى الشاشة الرئيسية»، ثم «إضافة»."
    : "افتح الصفحة في Chrome، ومن قائمة ⋮ اختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».";
  showGuide(ios);
  refresh();
  standalone.addEventListener("change", refresh);
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    pendingPrompt = event;
    refresh();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    refresh();
  });
  button.addEventListener("click", async () => {
    if (!pendingPrompt) {
      showGuide(true);
      return;
    }
    const prompt = pendingPrompt;
    pendingPrompt = null;
    try {
      await prompt.prompt();
      if ((await prompt.userChoice).outcome === "dismissed") showGuide(true);
    } catch {
      showGuide(true);
    }
  });
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/booking-sw.js", {scope:"/"}).catch(console.error);
  }
})();
