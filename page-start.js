history.scrollRestoration = "manual";
  if (location.hash) history.replaceState(history.state, "", location.pathname + location.search);
// Load the web fonts without holding back the first paint; text shows in a system font until they arrive.
const webFonts = document.createElement("link");
webFonts.rel = "stylesheet";
webFonts.href = "https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&family=Montserrat:wght@400;600;800&display=swap";
document.head.append(webFonts);
