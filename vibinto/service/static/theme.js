(() => {
  const key = 'vibinto.theme';
  function set(value) {
    const theme = value === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try { localStorage.setItem(key, theme); } catch {}
  }
  let saved;
  try { saved = localStorage.getItem(key); } catch {}
  set(saved);
  window.vibintoTheme = { set };
})();
