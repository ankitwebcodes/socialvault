const APP = 'http://127.0.0.1:47831';
const JOB_TTL = 5 * 60e3;

async function api(path, body) {
  let r;
  try {
    r = await fetch(APP + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch { return { ok: false, code: 0, error: 'Open the SocialVault app first' }; }
  const j = await r.json().catch(() => ({}));
  return { ...j, ok: r.ok, code: r.status };
}
const token = async () => (await chrome.storage.local.get('token')).token;
async function call(path, body) {
  const t = await token();
  if (!t) return { ok: false, code: 401, error: 'This profile is not connected yet' };
  return api(path, { ...body, token: t });
}
async function avatar(url) {
  try {
    if (new URL(url).hostname !== 'pbs.twimg.com') return '';
    const b = await (await fetch(url.replace(/_(normal|x96|bigger|mini)(\.\w+)?$/, '_200x200$2'))).blob();
    if (!/^image\/(jpeg|png|webp|gif)$/.test(b.type) || b.size > 200000) return '';
    const bytes = new Uint8Array(await b.arrayBuffer());
    let s = ''; for (const x of bytes) s += String.fromCharCode(x);
    return `data:${b.type};base64,${btoa(s)}`;
  } catch { return ''; }
}
const browserEmail = () => new Promise((res) => {
  try { chrome.identity.getProfileUserInfo({ accountStatus: 'ANY' }, (i) => res((i && i.email) || '')); } catch { res(''); }
});
async function save(details, n) {
  const { avatarUrl, ...d } = details;
  return call('/api/collect', { n, details: { ...d, avatar: avatarUrl ? await avatar(avatarUrl) : '', browserEmail: await browserEmail() } });
}
async function badge(tabId, text) {
  try {
    await chrome.action.setBadgeText({ tabId, text });
    await chrome.action.setBadgeBackgroundColor({ tabId, color: text === '✓' ? '#0b7a5c' : '#d9480f' });
  } catch { /* tab closed */ }
}

const handlers = {
  // SocialVault opened this profile: connect it, then go to X and collect.
  async pair({ n }, tab) {
    const r = await api('/api/pair', { n });
    if (!r.ok) return r;
    await chrome.storage.local.set({ token: r.token, profile: r.profile, job: { n, tab: tab.id, step: 'home', until: Date.now() + JOB_TTL } });
    await chrome.tabs.update(tab.id, { url: 'https://x.com/home' });
    return { ok: true };
  },
  async job(_, tab) {
    const { job } = await chrome.storage.local.get('job');
    return job && job.tab === tab.id && job.until > Date.now() ? { step: job.step } : {};
  },
  async found({ details, step }, tab) {
    const { job } = await chrome.storage.local.get('job');
    if (!job || job.tab !== tab.id) return { ok: false };
    const r = await save(details, job.n);
    if (!r.ok) return r;
    await badge(tab.id, '✓');
    if (step === 'home') {
      await chrome.storage.local.set({ job: { ...job, step: 'email' } });
      await chrome.tabs.update(tab.id, { url: 'https://x.com/settings/email' });
    } else {
      await chrome.storage.local.remove('job');
      await call('/api/job', { n: job.n, state: 'done' });
    }
    return { ok: true };
  },
  async end({ state }, tab) {
    const { job } = await chrome.storage.local.get('job');
    if (!job || job.tab !== tab.id) return { ok: false };
    // Signed out: keep the job so that signing in continues it.
    if (state !== 'signedout') await chrome.storage.local.remove('job');
    return call('/api/job', { n: job.n, state });
  },
  // Outside a job nothing is sent but the handle, to ask "is this one saved?".
  async seen({ handle }, tab) {
    const r = await call('/api/status', { handle });
    if (r.ok) await badge(tab.id, r.saved ? '' : '+');
    return { ok: true };
  },
  async status({ handle }) {
    const r = await call('/api/status', { handle });
    const { profile } = await chrome.storage.local.get('profile');
    return { ...r, profile };
  },
  async save({ details, tabId }) {
    const r = await save(details);
    if (r.ok && tabId) await badge(tabId, '✓');
    return r;
  },
};
chrome.runtime.onMessage.addListener((m, s, reply) => {
  const f = Object.hasOwn(handlers, m.type) && handlers[m.type];
  if (!f) return false;
  f(m, s.tab).then(reply, (e) => reply({ ok: false, error: e.message }));
  return true;
});
// Just installed: wake up a connect page that is already waiting.
chrome.runtime.onInstalled.addListener(async () => {
  for (const t of await chrome.tabs.query({ url: 'http://127.0.0.1/*' })) {
    if (t.url && t.url.startsWith(`${APP}/link`)) chrome.tabs.reload(t.id);
  }
});
