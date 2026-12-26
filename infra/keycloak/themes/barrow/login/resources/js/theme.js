// Light, dark or like the device: the app says which one in the address, and the later steps of signing in keep it.
(() => {
  let theme = new URLSearchParams(location.search).get('theme');
  try {
    if (theme) sessionStorage.setItem('barrow.theme', theme);
    else theme = sessionStorage.getItem('barrow.theme');
  } catch { /* storage can be blocked: then it is light */ }
  document.documentElement.dataset.theme = ['light', 'dark', 'system'].includes(theme) ? theme : 'light';
})();
