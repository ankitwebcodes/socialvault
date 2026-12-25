const $ = (i) => document.getElementById(i);
const say = (h, p) => { const m = $('msg'); m.hidden = false; m.children[0].textContent = h; m.children[1].textContent = p; };
(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let d = null;
  try { d = await chrome.tabs.sendMessage(tab.id, { type: 'read' }); } catch { /* not an X tab */ }
  const s = await chrome.runtime.sendMessage({ type: 'status', handle: d ? d.handle : '' });
  if (s.profile) $('profile').textContent = s.profile.name;
  if (s.code === 0) return say('SocialVault is not open', 'Open the app on this computer, then click this icon again.');
  if (s.code === 423) return say('Your vault is locked', 'Unlock SocialVault, then click this icon again.');
  if (s.code === 401) return say('Connect this profile', 'In SocialVault, go to Collect and click Collect next to this profile.');
  if (!d) return say('Open X in this tab', 'Go to x.com and sign in. Your account appears here.');
  $('form').hidden = false;
  $('name').textContent = d.name || d.handle;
  $('handle').textContent = '@' + d.handle + (s.saved ? ' (already in your vault)' : '');
  if (d.avatarUrl) { $('pic').src = d.avatarUrl; $('pic').hidden = false; }
  $('email').value = d.email || '';
  if (s.has.email && !d.email) $('email').placeholder = 'Saved. Type to replace';
  for (const f of ['xPassword', 'emailPassword']) $(f).placeholder = s.has[f] ? 'Saved. Type to replace' : '';
  if (s.saved) $('save').textContent = 'Update in vault';
  $('form').onsubmit = async (e) => {
    e.preventDefault(); $('save').disabled = true;
    const typed = {}; for (const f of ['email', 'xPassword', 'emailPassword', 'notes']) if ($(f).value) typed[f] = $(f).value;
    const r = await chrome.runtime.sendMessage({ type: 'save', tabId: tab.id, details: { ...d, typed } });
    $('result').className = r.ok ? 'ok' : ''; $('result').textContent = r.ok ? 'Saved to your vault.' : r.error;
    $('save').disabled = false;
    if (r.ok) $('xPassword').value = $('emailPassword').value = '';
  };
})();
