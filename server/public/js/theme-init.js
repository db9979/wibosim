// Farbschema so früh wie möglich setzen (vor dem ersten Rendern), damit kein falsches Schema aufblitzt.
// Klassisches Skript (kein Modul, kein defer): wird im <head> synchron geladen. Logik: js/theme.js.
(function () {
  var pref = 'system';
  try { var v = JSON.parse(localStorage.getItem('wibo.theme')); if (v === 'light' || v === 'dark') pref = v; } catch (e) { /* egal */ }
  var light = pref === 'light' || (pref === 'system' && !!window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches);
  var root = document.documentElement;
  root.setAttribute('data-theme', light ? 'light' : 'dark');
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', light ? '#f2f4f8' : '#0b0f17');
})();
