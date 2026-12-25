// Runs on SocialVault's own "connect" page and passes its one-time code on.
(async () => {
  if (location.port !== '47831' || location.pathname !== '/link') return;
  const root = document.documentElement;
  root.dataset.sv = 'found';
  const r = await chrome.runtime.sendMessage({ type: 'pair', n: new URLSearchParams(location.search).get('n') });
  if (!r || !r.ok) { root.dataset.svMessage = (r && r.error) || 'Something went wrong'; root.dataset.sv = 'error'; }
})();
