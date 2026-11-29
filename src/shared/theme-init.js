/**
 * Synchronous early theme initialiser for extension HTML pages.
 * Runs in <head> immediately after <meta name="color-scheme"> to prevent FOUC
 * while complying with Manifest V3 CSP (no inline scripts).
 */
(() => {
  try {
    const stored = localStorage.getItem('focus-mode-theme');
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta && (stored === 'light' || stored === 'dark')) {
      meta.content = stored;
    }
  } catch {
    // Fall back gracefully to system color-scheme ("light dark").
  }
})();
