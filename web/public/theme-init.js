// Runs before first paint so a saved light or dark choice never flashes the other theme (app/theme.ts does the rest).
try {
  var mode = JSON.parse(localStorage.getItem("bz_theme"));
  if (mode === "light" || mode === "dark") document.documentElement.setAttribute("data-theme", mode);
} catch (e) {}
