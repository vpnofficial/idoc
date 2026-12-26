try {
  if (localStorage.getItem('idoc.theme') === 'dark') document.documentElement.dataset.theme = 'dark';
} catch { /* Storage is optional. */ }
