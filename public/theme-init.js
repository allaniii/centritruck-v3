// Synchronous, before styles: use the saved appearance without a theme flash.
(() => {
  let theme = 'dark';
  try {
    if (localStorage.getItem('centritruck.theme') === 'light') theme = 'light';
  } catch { /* Storage can be blocked; dark remains the safe default. */ }
  document.documentElement.dataset.theme = theme;
})();
