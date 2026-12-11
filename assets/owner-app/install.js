(() => {
  const publicBooking = document.currentScript.hasAttribute("data-public-booking");
  const help = document.querySelector("#install-help");
  const action = document.querySelector("#install-action");
  const guide = document.querySelector("#install-guide");
  const standalone = matchMedia("(display-mode: standalone)");
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const android = /Android/.test(navigator.userAgent);
  let installPrompt;

  function showHelp() {
    help.hidden = standalone.matches || navigator.standalone || !(ios || android || installPrompt);
  }
  guide.textContent = ios
    ? "افتح الصفحة في Safari، واضغط مشاركة، ثم إضافة إلى الشاشة الرئيسية، وبعدها إضافة."
    : "من قائمة Chrome اختار تثبيت التطبيق أو إضافة إلى الشاشة الرئيسية.";
  showHelp();
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    action.hidden = false;
    showHelp();
  });
  action.addEventListener("click", async () => {
    if (!installPrompt) return;
    const prompt = installPrompt;
    installPrompt = null;
    action.hidden = true;
    await prompt.prompt();
  });
  window.addEventListener("appinstalled", () => { help.hidden = true; });
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register(publicBooking ? "/booking-sw.js" : "/owner-sw.js", { scope: publicBooking ? "/" : "/admin" }).catch(console.error);
  }
})();
