// Reads the signed-in account's public details, and its email or phone when a
// settings page that shows them is open. It never reads password boxes.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/;

  function handle() {
    const a = $('a[data-testid="AppTabBar_Profile_Link"]');
    const m = a && (a.getAttribute('href') || '').match(/^\/(\w{1,20})$/);
    if (m) return m[1];
    const s = $('[data-testid="SideNav_AccountSwitcher_Button"]');
    const t = s && s.textContent.match(/@(\w{1,20})/);
    return t ? t[1] : '';
  }
  // X ships the signed-in user's public profile inside the page itself.
  function embedded(h) {
    for (const s of document.scripts) {
      const t = s.textContent;
      if (!t.includes('__INITIAL_STATE__')) continue;
      try {
        const from = t.indexOf('{', t.indexOf('__INITIAL_STATE__'));
        const end = t.indexOf(';window.__META_DATA__', from);
        const st = JSON.parse(t.slice(from, end > 0 ? end : t.lastIndexOf('}') + 1));
        const u = Object.values(st.entities.users.entities).find((x) => x.screen_name && x.screen_name.toLowerCase() === h.toLowerCase());
        if (u) return { xid: u.id_str, name: u.name, followers: u.followers_count, avatarUrl: u.profile_image_url_https };
      } catch { /* format changed: the visible page is enough */ }
    }
    return {};
  }
  function contact() {
    if (!/^\/settings\/(email|phone|your_twitter_data\/account|account)/.test(location.pathname)) return {};
    const main = $('main') || document.body, out = {};
    const texts = [...main.querySelectorAll('input:not([type=password])')].map((i) => i.value).concat(main.innerText.split('\n'));
    for (const t of texts) {
      const e = t.match(EMAIL);
      if (e && !out.email) out.email = e[0];
      else if (!out.phone && /^\+\d[\d\s()-]{7,18}$/.test(t.trim())) out.phone = t.trim();
    }
    return out;
  }
  function read() {
    const h = handle();
    if (!h) return null;
    const sw = $('[data-testid="SideNav_AccountSwitcher_Button"]');
    const img = sw && $('img[src*="pbs.twimg.com/profile_images"]', sw);
    const name = sw && [...sw.querySelectorAll('span')].map((s) => s.textContent.trim()).find((t) => t && !t.startsWith('@'));
    const e = embedded(h);
    const d = { handle: h, ...e, ...contact() };
    if (name) d.name = name;
    if (img) d.avatarUrl = img.src;
    return d;
  }
  const send = (m) => chrome.runtime.sendMessage(m).catch(() => null);

  chrome.runtime.onMessage.addListener((m, _s, reply) => { if (m.type === 'read') reply(read()); });

  async function run() {
    const job = (await send({ type: 'job' })) || {};
    let told = false;
    for (let i = 0; i < 240; i++) {
      const d = read();
      if (d && !job.step) return send({ type: 'seen', handle: d.handle });
      // Give the settings page up to 8 seconds to show the email.
      if (d && (job.step === 'home' || d.email || i >= 16)) {
        if (job.step === 'home') await wait(700);
        const r = await send({ type: 'found', step: job.step, details: read() || d });
        if (r && r.ok) return;
      }
      if (!d && job.step && i === 30 && !told) { told = true; send({ type: 'end', state: 'signedout' }); }
      await wait(i < 60 ? 500 : 1500);
    }
  }
  run();
})();
