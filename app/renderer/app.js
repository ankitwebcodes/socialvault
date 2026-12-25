'use strict';
/* global sv, ICONS */
// h`` escapes every value; wrap trusted markup in raw().
const raw = (s) => ({ __html: s });
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const part = (v) => (v == null || v === false ? '' : Array.isArray(v) ? v.map(part).join('') : v.__html !== undefined ? v.__html : esc(v));
const h = (s, ...v) => raw(s.reduce((o, t, i) => o + part(v[i - 1]) + t));
const icon = (n) => raw(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`);
const $ = (s, r = document) => r.querySelector(s);
const root = $('#app'), layer = $('#layer');
const put = (el, t) => { el.innerHTML = part(t); };

const S = { st: null, page: 'accounts', accounts: [], profiles: [], groups: [], group: '', q: '', tag: '', sel: null, edit: null, shown: {}, jobs: {}, running: false, csv: null, imported: 0, reason: '' };
const FIELD = { xPassword: 'X password', email: 'Email', emailPassword: 'Email password', totp: '2FA' };
const COPIED = { handle: 'Username', email: 'Email', xPassword: 'X password', emailPassword: 'Email password', phone: 'Phone', recoveryEmail: 'Recovery email', code: '2FA code', backupCodes: 'Backup codes', notes: 'Notes' };

function toast(text, bad) {
  const t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = text;
  $('#toasts').append(t); setTimeout(() => t.remove(), bad ? 5500 : 2800);
}
async function attempt(fn) { try { return await fn(); } catch (e) { toast(e.message, true); } }
const call = sv.call;

async function refresh() {
  S.st = await call('state');
  if (S.st.unlocked) {
    [S.accounts, S.profiles, S.groups] = await Promise.all([call('accounts'), call('profiles'), call('groups')]);
    if (S.group && S.group !== 'none' && !S.groups.some((g) => g.id === S.group)) S.group = '';
  }
}
// Everything that has to cope with an entry that isn't an X account.
const titleOf = (a) => a.name || (a.handle ? '@' + a.handle : 'Untitled');
const subOf = (a) => (a.handle ? '@' + a.handle : a.email || '');
const groupName = (id) => { const g = S.groups.find((x) => x.id === id); return g ? g.name : ''; };

/* ---------- Lock screen ---------- */
function dial() {
  let t = '';
  for (let i = 0; i < 60; i++) {
    const big = i % 5 === 0;
    t += `<line class="tick${big ? ' big' : ''}" x1="200" y1="24" x2="200" y2="${big ? 44 : 36}" transform="rotate(${i * 6} 200 200)"/>`;
    if (i % 10 === 0) t += `<text x="200" y="68" transform="rotate(${i * 6} 200 200)">${i}</text>`;
  }
  const grips = [0, 72, 144, 216, 288].map((a) => `<rect class="grip" x="191" y="118" width="18" height="44" rx="9" transform="rotate(${a} 200 200)"/>`).join('');
  return raw(`<svg class="dial" viewBox="0 0 400 400" aria-hidden="true"><path class="mark" d="M188 -14h24l-12 20z"/><g class="turn"><circle class="rim" cx="200" cy="200" r="188"/>${t}<circle class="hub" cx="200" cy="200" r="98"/>${grips}<circle class="grip" cx="200" cy="200" r="16"/></g></svg>`);
}
let angle = 0;
function gate() {
  const fresh = !S.st.exists;
  layer.innerHTML = ''; angle = 0;
  put(root, h`<div class="gate"><div class="dialside">${dial()}</div>
  ${fresh ? h`<form id="gate"><h1>Create your vault</h1><p class="soft">One master password protects every account you save. Everything stays on this computer.</p>
    <label class="field">Master password${pw('p1', 'new-password')}<span class="hint">At least 8 characters. A few random words work well.</span></label>
    <label class="field">Type it again${pw('p2', 'new-password')}</label>
    <div class="notice">${icon('warn')}<span><b>Nobody can reset this password.</b> Write it down somewhere safe. Without it, the vault cannot be opened.</span></div>
    <p class="err" role="alert"></p><button class="btn hot wide">Create vault</button><button type="button" class="btn wide" data-act="restore">Restore a backup</button></form>`
    : h`<form id="gate"><h1>Welcome back</h1><p class="soft">${S.reason || 'Enter your master password to open the vault.'}</p>
    <label class="field">Master password${pw('p1', 'current-password')}</label>
    <p class="err" role="alert"></p><button class="btn hot wide">${icon('unlock')}Unlock</button>
    ${S.st.prefs.touch && h`<button type="button" class="btn wide" data-act="touch">${icon('finger')}Use Touch ID</button>`}</form>`}</div>`);
  $('#p1').focus();
  root.oninput = (e) => { if (e.target.closest('#gate')) { angle += e.inputType && e.inputType.startsWith('delete') ? -24 : 24; $('.turn').style.transform = `rotate(${angle}deg)`; } };
  $('#gate').onsubmit = async (e) => {
    e.preventDefault();
    const b = $('#gate .hot'), err = $('#gate .err'); err.textContent = '';
    if (fresh && $('#p1').value !== $('#p2').value) { err.textContent = 'The two passwords do not match.'; return; }
    b.disabled = true;
    try { await call(fresh ? 'create' : 'unlock', $('#p1').value); await enter(); }
    catch (x) { err.textContent = x.message; b.disabled = false; $('#p1').select(); }
  };
}
const pw = (id, ac, val = '') => h`<span class="withbtn"><input id="${id}" name="${id}" type="password" autocomplete="${ac}" value="${val}"><button type="button" class="ico" data-act="peek" aria-label="Show or hide what you typed">${icon('eye')}</button></span>`;
async function enter() {
  $('.gate').classList.add('open'); $('.turn').style.transform = `rotate(${angle + 300}deg)`;
  await refresh(); S.reason = ''; S.page = 'accounts';
  setTimeout(render, matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 780);
}

/* ---------- Pages ---------- */
const NAV = [['accounts', 'users', 'Accounts'], ['collect', 'plug', 'Collect'], ['import', 'key', 'Import passwords'], ['settings', 'gear', 'Settings']];
function render() {
  if (!S.st.unlocked) return gate();
  const scroll = $('.main') ? $('.main').scrollTop : 0;
  put(root, h`<div class="shell"><nav class="side"><div class="brand">SocialVault</div>
    ${NAV.map(([p, i, l]) => h`<button class="nav" data-act="go" data-p="${p}" ${S.page === p && !(p === 'accounts' && S.group) ? raw('aria-current="page"') : ''}>${icon(i)}${l}${p === 'accounts' && S.accounts.length ? h`<span class="n">${S.accounts.length}</span>` : ''}</button>`)}
    ${groupNav()}
    <p class="local">Stored only on this computer</p><button class="nav" data-act="lock">${icon('lock')}Lock</button></nav>
    <main class="main">${{ accounts, collect, import: importer, settings }[S.page]()}</main></div>`);
  $('.main').scrollTop = scroll;
}
const av = (a) => (a.avatar ? h`<img class="av" src="${a.avatar}" alt="">` : h`<span class="av" aria-hidden="true">${(a.name || a.handle)[0].toUpperCase()}</span>`);
const where = (a) => { if (!a.browser) return ''; const p = S.profiles.find((x) => x.app === a.browser.app && x.dir === a.browser.dir); return p ? `${p.browser}, ${p.name}` : ''; };
const inGroup = (a) => (S.group === '' ? true : S.group === 'none' ? (!a.group || !S.groups.some((g) => g.id === a.group)) : a.group === S.group);
function filtered() {
  const q = S.q.toLowerCase().replace(/^@/, '');
  return S.accounts.filter((a) => inGroup(a) && (!S.tag || (a.tags || []).includes(S.tag)) && (!q || [a.handle, a.name, a.email, a.phone, a.notes, where(a), groupName(a.group), ...(a.tags || [])].some((x) => (x || '').toLowerCase().includes(q))))
    .sort((a, b) => !!b.fav - !!a.fav || titleOf(a).localeCompare(titleOf(b)));
}
function groupNav() {
  const ung = S.accounts.filter((a) => !a.group || !S.groups.some((g) => g.id === a.group)).length;
  const row = (id, name, count, color) => h`<button class="gnav ${color != null ? 'c' + color : ''}" data-act="pick" data-g="${id}" ${S.page === 'accounts' && S.group === id ? raw('aria-current="page"') : ''}><span class="gdot"></span><span class="gname">${name}</span><span class="n">${count}</span>${id && id !== 'none' ? h`<span class="gedit" data-act="gmenu" data-g="${id}" role="button" tabindex="0" aria-label="Manage group ${name}">${icon('pen')}</span>` : ''}</button>`;
  return h`<div class="gsec"><div class="glabel">Groups</div>
    ${row('', 'All', S.accounts.length, null)}
    ${S.groups.map((g) => row(g.id, g.name, g.count, g.color))}
    ${ung && S.groups.length ? row('none', 'Ungrouped', ung, null) : ''}
    <button class="gnav add" data-act="gadd">${icon('plus')}New group</button></div>`;
}
function accounts() {
  if (!S.accounts.length) return h`<div class="top"><h1>Let’s fill your vault</h1></div><div class="paths">
    <button class="path main1" data-act="go" data-p="collect"><span class="mini" aria-hidden="true">${[0, 3, 1, 5, 7].map((c) => h`<span class="c${c}"></span>`)}</span><h2>Collect from Chrome and Brave</h2><p class="soft">The plugin reads the X account in each browser profile and saves it here.</p><span class="btn hot">Start collecting</span></button>
    <button class="path" data-act="go" data-p="import">${icon('key')}<h2>Import passwords</h2><p class="soft">Use the password file your browser can export.</p></button>
    <button class="path" data-act="add">${icon('pen')}<h2>Add one by hand</h2><p class="soft">Type in the details yourself. Passwords are optional.</p></button></div>`;
  const inView = S.accounts.filter(inGroup);
  const tags = [...new Set(inView.flatMap((a) => a.tags || []))].sort(), v = S.st.prefs.view;
  const heading = S.group === 'none' ? 'Ungrouped' : S.group ? groupName(S.group) : 'Accounts';
  return h`<div class="top"><h1>${heading}</h1><label class="search">${icon('search')}<input id="q" type="search" placeholder="Search" aria-label="Search accounts" value="${S.q}"></label>
    <div class="seg"><button data-act="view" data-v="cards" aria-pressed="${v === 'cards'}" aria-label="Show as cards">${icon('grid')}</button><button data-act="view" data-v="table" aria-pressed="${v === 'table'}" aria-label="Show as a list">${icon('rows')}</button></div>
    <button class="btn hot" data-act="add">${icon('plus')}Add</button></div>
    ${S.group && S.group !== 'none' ? h`<p class="lede">${inView.length} ${inView.length === 1 ? 'entry' : 'entries'} in this group.</p>` : ''}
    ${tags.length ? h`<div class="tags"><button class="chip" data-act="tag" data-t="" aria-pressed="${!S.tag}">All</button>${tags.map((t) => h`<button class="chip" data-act="tag" data-t="${t}" aria-pressed="${S.tag === t}">${t}</button>`)}</div>` : ''}
    <div id="list">${list()}</div>`;
}
const slots = (a) => ({ xPassword: a.handle ? 'X password' : 'Password', email: 'Email', emailPassword: 'Email password', totp: '2FA' });
function list() {
  const rows = filtered();
  if (!rows.length) return h`<p class="soft">${S.q || S.tag ? 'Nothing matches. Try another search or tag.' : S.group ? 'No entries in this group yet. Add one, or set an entry’s group when you edit it.' : 'No accounts yet.'}</p>`;
  if (S.st.prefs.view === 'table') return h`<table><thead><tr><th>Account</th><th>Email</th><th>Browser profile</th><th><span class="soft">Copy or open</span></th></tr></thead><tbody>${rows.map((a) => h`<tr class="c${a.color}"><td><button class="who" data-act="open" data-id="${a.id}">${av(a)}<span><b>${titleOf(a)}</b>${subOf(a) && h`<br><span class="soft">${subOf(a)}</span>`}</span></button></td><td>${a.email || h`<span class="soft">Not added</span>`}</td><td>${a.handle ? (where(a) || h`<span class="soft">Not set</span>`) : h`<span class="soft">—</span>`}</td><td class="acts">${quick(a)}${a.handle && where(a) && h`<button class="ico" data-act="launch" data-id="${a.id}" title="Open on X" aria-label="Open ${titleOf(a)} on X">${icon('ext')}</button>`}</td></tr>`)}</tbody></table>`;
  return h`<div class="grid">${rows.map((a) => h`<article class="pass c${a.color} ${S.sel === a.id ? 'sel' : ''}"><div class="band"></div>
    <button class="ico star ${a.fav ? 'on' : ''}" data-act="fav" data-id="${a.id}" aria-pressed="${!!a.fav}" aria-label="Keep ${titleOf(a)} at the top">${icon('star')}</button>
    <button class="body" data-act="open" data-id="${a.id}">${av(a)}<span class="nm">${titleOf(a)}</span><span class="ln">${subOf(a) || '\u00a0'}</span>
    <span class="slots">${Object.entries(slots(a)).map(([f, l]) => h`<span class="slot ${(f === 'email' ? a.email : a.has[f]) ? 'on' : ''}">${l}</span>`)}</span></button>
    <div class="foot">${a.handle && where(a) ? h`<button class="go" data-act="launch" data-id="${a.id}" title="Open this account in its browser profile">${icon('ext')}<span>${where(a)}</span></button>` : groupName(a.group) ? h`<button class="go soft" data-act="pick" data-g="${a.group}" title="Show this group">${icon('tag')}<span>${groupName(a.group)}</span></button>` : h`<button class="go soft" data-act="edit" data-id="${a.id}">${icon('pen')}<span>Add details</span></button>`}${quick(a)}</div></article>`)}</div>`;
}
const quick = (a) => h`${a.has.xPassword && h`<button class="ico" data-act="copy" data-id="${a.id}" data-f="xPassword" title="Copy ${a.handle ? 'X password' : 'password'}" aria-label="Copy password for ${titleOf(a)}">${icon('key')}</button>`}${a.email && h`<button class="ico" data-act="copy" data-id="${a.id}" data-f="email" title="Copy email" aria-label="Copy email for ${titleOf(a)}">${icon('mail')}</button>`}`;

/* ---------- Account drawer ---------- */
let tick;
function drawer() {
  clearInterval(tick);
  const a = S.accounts.find((x) => x.id === S.sel);
  if (S.edit) return editor();
  if (!a) { layer.innerHTML = ''; return; }
  const line = (f, i, label, val, secret) => {
    const has = secret ? a.has[f] : !!val, shown = S.shown[f];
    return h`<div class="rowline ${has ? '' : 'none'}">${icon(i)}<div class="v"><small>${label}</small><div class="val ${secret && has ? 'mono' : ''}">${!has ? 'Not added' : secret ? (shown || '••••••••••••') : val}</div></div>
      ${has ? h`${secret && h`<button class="ico" data-act="reveal" data-f="${f}" aria-label="${shown ? 'Hide' : 'Show'} ${label}">${icon(shown ? 'eyeoff' : 'eye')}</button>`}<button class="ico" data-act="copy" data-id="${a.id}" data-f="${f}" aria-label="Copy ${label}">${icon('copy')}</button>` : h`<button class="linkbtn" data-act="edit" data-id="${a.id}" data-f="${f}">Add</button>`}</div>`;
  };
  put(layer, h`<aside class="drawer c${a.color}" aria-label="Account details"><div class="head"><button class="ico" data-act="edit" data-id="${a.id}" aria-label="Edit" title="Edit">${icon('pen')}</button><button class="ico" data-act="delete" data-id="${a.id}" aria-label="Delete" title="Delete">${icon('trash')}</button><button class="ico" data-act="close" aria-label="Close">${icon('x')}</button></div>
    <div class="id">${av(a)}<h2>${titleOf(a)}</h2><p class="soft">${subOf(a) || (a.handle ? '' : 'Entry')}${a.handle && a.followers != null ? `, ${a.followers.toLocaleString()} followers` : ''}</p>${groupName(a.group) ? h`<p class="soft">${icon('tag')} ${groupName(a.group)}</p>` : ''}${(a.tags || []).length ? h`<p class="soft">${a.tags.join(', ')}</p>` : ''}</div>
    <div class="scroll">${a.handle && where(a) ? h`<button class="btn hot wide" data-act="launch" data-id="${a.id}">${icon('ext')}Open in ${where(a)}</button>` : ''}
    <h3 class="group">${a.handle ? 'X login' : 'Login'}</h3>${line('handle', 'at', 'Username', a.handle ? '@' + a.handle : '')}${line('xPassword', 'key', a.handle ? 'X password' : 'Password', '', true)}
    ${a.has.totp ? h`<div class="rowline">${icon('shield')}<div class="v"><small>2FA code</small><div class="totp" id="code">······</div></div><span class="left" id="left"></span><button class="ico" data-act="copy" data-id="${a.id}" data-f="code" aria-label="Copy 2FA code">${icon('copy')}</button></div>` : line('totp', 'shield', '2FA code', '', true)}
    <h3 class="group">Email login</h3>${line('email', 'mail', a.email && a.emailGuess ? 'Email (from the browser profile, please check)' : 'Email', a.email)}${line('emailPassword', 'key', 'Email password', '', true)}
    <h3 class="group">Recovery and notes</h3>${line('phone', 'phone', 'Phone', a.phone)}${line('recoveryEmail', 'life', 'Recovery email', a.recoveryEmail)}${line('backupCodes', 'shield', 'Backup codes', '', true)}${line('notes', 'note', 'Notes', a.notes)}</div></aside>`);
  if (a.has.totp) {
    const run = async () => { try { const c = await call('code', a.id); if (c && $('#code')) { $('#code').textContent = `${c.code.slice(0, 3)} ${c.code.slice(3)}`; $('#left').textContent = `${c.left}s`; } } catch { clearInterval(tick); } };
    run(); tick = setInterval(run, 1000);
  }
}
function editor() {
  const a = S.edit, b = a.browser ? `${a.browser.app}|${a.browser.dir}` : '';
  const inp = (n, l, opt, extra = '') => h`<label class="field">${l}${opt && h` <i>optional</i>`}<input name="${n}" value="${a[n] || ''}" autocomplete="off">${extra && h`<span class="hint">${extra}</span>`}</label>`;
  const sec = (n, l) => h`<label class="field">${l} <i>optional</i>${pw(n, 'off', a[n] || '')}</label>`;
  put(layer, h`<form class="drawer edit" id="edit" aria-label="${a.id ? 'Edit entry' : 'Add entry'}"><div class="top2"><h2>${a.id ? `Edit ${titleOf(a)}` : 'Add an entry'}</h2><button type="button" class="ico" data-act="canceledit" aria-label="Close">${icon('x')}</button></div>
    <div class="scroll">${inp('handle', 'X username', 1, 'Leave blank for a non-X login, like a Gmail or Facebook account.')}${inp('name', 'Name', 1, 'Shown on the card. Required if there’s no username.')}
    <label class="field">Group <select name="group"><option value="">Ungrouped</option>${S.groups.map((g) => h`<option value="${g.id}" ${a.group === g.id ? raw('selected') : ''}>${g.name}</option>`)}</select></label>
    <h3 class="group">Logins</h3>${sec('xPassword', 'Password')}${inp('email', 'Email', 1)}${sec('emailPassword', 'Email password')}
    <label class="field">2FA setup key <i>optional</i>${pw('totp', 'off', a.totp || '')}<span class="hint">The long key shown when you set up an authenticator app. The vault then shows the 6-digit codes.</span></label>
    <h3 class="group">Where it lives</h3><label class="field">Browser profile <i>optional</i><select name="browser"><option value="">Not set</option>${S.profiles.map((p) => h`<option value="${p.app}|${p.dir}" ${b === `${p.app}|${p.dir}` ? raw('selected') : ''}>${p.browser}, ${p.name}</option>`)}</select></label>
    ${inp('tags', 'Tags', 1, 'Separate with commas, like: client, crypto')}
    <h3 class="group">Recovery and notes</h3>${inp('phone', 'Phone', 1)}${inp('recoveryEmail', 'Recovery email', 1)}<label class="field">Backup codes <i>optional</i><textarea name="backupCodes">${a.backupCodes || ''}</textarea></label><label class="field">Notes <i>optional</i><textarea name="notes">${a.notes || ''}</textarea></label></div>
    <div class="formfoot"><button type="button" class="btn" data-act="canceledit">Cancel</button><button class="btn hot">Save</button></div></form>`);
  const f = $('#edit');
  const first = f.elements[S.focus] || f.elements.handle; S.focus = null; first.focus(); first.scrollIntoView({ block: 'center' });
  f.onsubmit = (e) => { e.preventDefault(); attempt(async () => {
    const v = Object.fromEntries(new FormData(f)); const [app, ...dir] = v.browser.split('|');
    v.browser = app ? { app, dir: dir.join('|') } : null; v.tags = v.tags.split(',');
    if (a.id) v.id = a.id;
    S.sel = await call('save', v); S.edit = null; S.shown = {}; await refresh(); render(); drawer(); toast('Saved');
  }); };
}

/* ---------- Collect ---------- */
function collect() {
  const linked = S.profiles.filter((p) => p.linked), by = {};
  for (const p of S.profiles) (by[p.browser] = by[p.browser] || []).push(p);
  return h`<div class="top"><h1>Collect from browsers</h1>${linked.length ? h`<button class="btn hot" data-act="collectall" ${S.running ? raw('disabled') : ''}>${icon('plug')}Collect from ${linked.length === 1 ? '1 connected profile' : `all ${linked.length} connected profiles`}</button>` : ''}</div>
    <p class="lede">Click Collect next to a profile. That profile opens, the plugin reads the X account signed in there, and it appears in your vault. The first time in each profile, you add the plugin, which takes about 20 seconds.</p>
    ${S.st.bridgeError ? h`<div class="notice">${icon('warn')}<span>${S.st.bridgeError}</span></div><br>` : ''}
    <div class="facts"><div><h3>Collected for you</h3><p class="soft">Username, name, photo, followers, browser profile, and the email if X shows it.</p></div><div><h3>Needs you</h3><p class="soft">Passwords. Browsers do not let plugins read saved ones, so <button class="linkbtn" data-act="go" data-p="import">import them</button> or type them in.</p></div></div>
    ${S.profiles.length ? Object.entries(by).map(([b, ps]) => h`<section class="browser"><h2>${b}</h2><div class="plist">${ps.map(prow)}</div></section>`) : h`<p class="soft">No Chrome or Brave profiles were found on this computer.</p>`}
    <button class="btn" data-act="plugin">${icon('folder')}Show plugin folder</button>`;
}
function prow(p) {
  const key = `${p.app}|${p.dir}`, j = S.jobs[key];
  const st = !j ? (p.linked ? h`<span class="st ok">Plugin connected</span>` : h`<span class="st">Plugin not added yet</span>`)
    : j.state === 'opening' ? h`<span class="st"><span class="spin"></span>Continue in ${p.browser}</span>`
    : j.state === 'connected' ? h`<span class="st"><span class="spin"></span>Reading X</span>`
    : j.state === 'signedout' ? h`<span class="st bad">Not signed in to X</span>`
    : j.state === 'timeout' ? h`<span class="st bad">No answer. Try again</span>`
    : h`<span class="st ok">Saved @${j.handle}</span>`;
  return h`<div class="prow"><span class="dot ${p.handles.length ? 'on' : ''}">${icon(p.handles.length ? 'check' : 'laptop')}</span><div class="v"><b>${p.name}</b><p>${[p.handles.map((x) => '@' + x).join(', '), p.email].filter(Boolean).join(', ') || 'No account collected yet'}</p></div>${st}<button class="btn" data-act="collect" data-app="${p.app}" data-dir="${p.dir}" ${S.running ? raw('disabled') : ''}>Collect</button></div>`;
}
async function startCollect(app, dir) {
  const key = `${app}|${dir}`;
  const n = await call('collect', app, dir);
  S.jobs[key] = { n, state: 'opening' }; render();
  return new Promise((res) => { S.jobs[key].end = res; });
}
async function collectAll() {
  S.running = true; let ok = 0;
  for (const p of S.profiles.filter((x) => x.linked)) {
    if (!S.st.unlocked) break;
    const key = `${p.app}|${p.dir}`;
    try {
      const end = startCollect(p.app, p.dir);
      const r = await Promise.race([end, new Promise((s) => setTimeout(s, 60e3, 'timeout'))]);
      if (r === 'done') ok++;
      else if (r === 'timeout' && S.jobs[key] && !S.jobs[key].handle) S.jobs[key].state = 'timeout';
    } catch (e) { toast(e.message, true); }
    if (S.st.unlocked) render();
  }
  S.running = false; if (S.st.unlocked) { render(); toast(`Finished. ${ok} ${ok === 1 ? 'profile' : 'profiles'} collected.`); }
}

/* ---------- Import ---------- */
function importer() {
  const c = S.csv;
  if (!c) return h`<div class="top"><h1>Import passwords</h1></div><p class="lede">Chrome and Brave can export the passwords you saved in them. SocialVault picks out the X and email logins and ignores the rest.</p>
    <ol class="steps"><li><b>Open the password manager in that browser profile.</b><br><span class="soft">Chrome: <span class="mono">chrome://password-manager/settings</span><br>Brave: <span class="mono">brave://password-manager/settings</span></span></li><li><b>Click “Download file” next to Export passwords.</b><br><span class="soft">Save it in Downloads. Avoid Desktop and Documents if iCloud syncs them.</span></li><li><b>Drop the file here.</b><br><span class="soft">You choose what goes in before anything is saved. Repeat for each profile.</span></li></ol>
    <div class="drop" id="drop">${icon('file')}<h3>Drop the password file here</h3><button class="btn hot" data-act="pickcsv">Choose file</button></div>`;
  if (c.done != null) return h`<div class="top"><h1>${c.done === 1 ? '1 password imported' : `${c.done} passwords imported`}</h1></div>
    <p class="lede">The file “${c.name}” still holds all of that profile’s passwords in plain text. Anyone who opens it can read them, so delete it now.</p><div class="bar"><button class="btn hot" data-act="delcsv">${icon('trash')}Delete the file permanently</button><button class="btn" data-act="closecsv">Keep it</button></div>`;
  const opts = [...S.accounts].sort((a, b) => a.handle.localeCompare(b.handle));
  return h`<div class="top"><h1>Check before importing</h1></div><p class="lede">${c.items.length ? `Found ${c.items.length} X or email ${c.items.length === 1 ? 'login' : 'logins'}.` : 'No X logins, or email logins that match your accounts, were found.'} ${c.ignored ? `${c.ignored} other ${c.ignored === 1 ? 'login was' : 'logins were'} ignored.` : ''} Email passwords appear only when that email is already on an account.</p>
    ${c.items.length ? h`<table><thead><tr><th></th><th>Login in the file</th><th>Goes to</th><th>What happens</th></tr></thead><tbody>${c.items.map((i) => h`<tr><td><input type="checkbox" data-k="${i.k}" aria-label="Import ${i.username}" ${i.unmatched || i.same || i.conflict || i.replaces ? '' : raw('checked')} ${i.same ? raw('disabled') : ''}></td><td><b>${i.username || 'No username'}</b><br><span class="soft">${i.host}</span></td><td>${i.unmatched ? h`<select class="pick" data-for="${i.k}" aria-label="Account for ${i.username}"><option value="">Choose account</option>${opts.map((a) => h`<option value="${a.id}">@${a.handle}</option>`)}</select>` : `@${i.handle}`}</td><td>${i.same ? 'Already saved' : i.unmatched ? 'Pick the account it belongs to' : i.conflict ? 'A different password for the same login' : i.replaces ? h`<span class="st bad">Replaces the saved ${FIELD[i.field]}</span>` : i.target ? `Adds ${FIELD[i.field]}` : 'Adds a new account'}</td></tr>`)}</tbody></table>` : ''}
    <div class="bar">${c.items.length ? h`<button class="btn hot" data-act="docsv">Import selected</button>` : ''}<button class="btn" data-act="closecsv">Choose another file</button></div>`;
}
const loadCsv = (get) => attempt(async () => { const r = await get(); if (r) { S.csv = r; render(); } });

/* ---------- Settings ---------- */
function settings() {
  const p = S.st.prefs, row = (t, d, c) => h`<div><div class="v"><b>${t}</b><p>${d}</p></div>${c}</div>`;
  return h`<div class="top"><h1>Settings</h1></div><div class="set">
    ${row('Appearance', 'Match your computer, or always use one.', h`<div class="seg">${[['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => h`<button data-act="theme" data-v="${v}" aria-pressed="${p.theme === v}">${l}</button>`)}</div>`)}
    ${row('Lock when idle', 'The vault also locks when your computer sleeps or its screen locks.', h`<select class="pick" id="autolock" aria-label="Lock when idle">${[[1, '1 minute'], [5, '5 minutes'], [10, '10 minutes'], [30, '30 minutes'], [60, '1 hour'], [0, 'Never']].map(([v, l]) => h`<option value="${v}" ${p.autoLock === v ? raw('selected') : ''}>${l}</option>`)}</select>`)}
    ${S.st.canTouch ? row('Touch ID', 'Unlock with your fingerprint. The key is kept in your Mac’s Keychain.', h`<button class="btn" data-act="settouch">${icon('finger')}${p.touch ? 'Turn off' : 'Turn on'}</button>`) : ''}
    ${row('Master password', 'Older backups keep the password they were made with.', h`<button class="btn" data-act="changepw">Change</button>`)}</div>
    <div class="set">${row('Backup', 'One encrypted file with everything. It needs your master password to open.', h`<button class="btn" data-act="backup">Save backup</button>`)}
    ${row('Merge in another vault', 'Add accounts from another computer’s backup. Nothing already here is overwritten. Good for bringing your Windows PC’s accounts over.', h`<button class="btn" data-act="merge">Choose file</button>`)}
    ${row('Restore', 'Replaces what is in the vault now. A copy of the current vault is kept.', h`<button class="btn" data-act="restore">Choose backup</button>`)}
    ${row('Vault file', 'An encrypted copy is also kept for each day you make changes, up to 10.', h`<button class="btn" data-act="showdata">${icon('folder')}Show</button>`)}</div>`;
}

/* ---------- Dialogs ---------- */
function modal(content, onsubmit) {
  const v = document.createElement('div'), back = document.activeElement; v.className = 'veil';
  v.innerHTML = part(h`<form class="modal" role="dialog" aria-modal="true">${content}</form>`);
  const close = () => { v.remove(); if (back && back.isConnected) back.focus(); };
  v.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === 'Tab') { const f = [...v.querySelectorAll('button,input')], i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } }
  });
  $('[data-x]', v).onclick = close;
  $('form', v).onsubmit = async (e) => { e.preventDefault(); const er = $('.err', v); if (er) er.textContent = ''; try { await onsubmit(v); close(); } catch (x) { if (er) er.textContent = x.message; else toast(x.message, true); } };
  document.body.append(v); ($('input', v) || $('[data-x]', v)).focus();
}
const foot = (l, cls = 'hot') => h`<div class="bar"><button type="button" class="btn" data-x>Cancel</button><button class="btn ${cls}">${l}</button></div>`;

/* ---------- Actions ---------- */
const A = {
  peek(b) { const i = b.previousElementSibling, on = i.type === 'password'; i.type = on ? 'text' : 'password'; put(b, icon(on ? 'eyeoff' : 'eye')); },
  async touch() { const e = $('#gate .err'); try { await call('unlockTouch'); await enter(); } catch (x) { e.textContent = x.message; S.st = await call('state'); } },
  async go(b) { S.page = b.dataset.p; close(); await refresh(); render(); $('.main').scrollTop = 0; },
  lock: () => call('lock'),
  add() { S.sel = null; S.shown = {}; S.edit = { tags: '', group: S.group && S.group !== 'none' ? S.group : '' }; drawer(); },
  pick(b) { S.group = b.dataset.g; S.page = 'accounts'; S.tag = ''; close(); render(); $('.main').scrollTop = 0; },
  gadd() {
    modal(h`<h2>New group</h2><label class="field">Name<input id="o" maxlength="40" placeholder="e.g. Gmail, X, Facebook"></label><p class="err" role="alert"></p>${foot('Create')}`, async (v) => { const id = await call('groupAdd', $('#o', v).value); S.group = id; S.page = 'accounts'; close(); await refresh(); render(); toast('Group created'); });
  },
  gmenu(b) {
    const g = S.groups.find((x) => x.id === b.dataset.g); if (!g) return;
    modal(h`<h2>Group</h2><label class="field">Name<input id="o" maxlength="40" value="${g.name}"></label>
      <div class="field">Colour<div class="swatches" id="sw">${[0, 1, 2, 3, 4, 5, 6, 7].map((c) => h`<button type="button" class="sw c${c} ${g.color === c ? 'on' : ''}" data-c="${c}" aria-label="Colour ${c + 1}"></button>`)}</div></div>
      <p class="err" role="alert"></p>
      <div class="bar"><button type="button" class="btn bad" data-act="gdel" data-g="${g.id}">Delete group</button><span class="spacer"></span><button type="button" class="btn" data-x>Cancel</button><button class="btn hot">Save</button></div>`,
      async (v) => { const on = $('.sw.on', v); await call('groupSet', g.id, { name: $('#o', v).value, color: on ? +on.dataset.c : g.color }); close(); await refresh(); render(); toast('Group updated'); });
    const veil = document.querySelector('.veil');
    veil.querySelectorAll('.sw').forEach((s) => { s.onclick = () => { veil.querySelectorAll('.sw').forEach((x) => x.classList.remove('on')); s.classList.add('on'); }; });
  },
  gdel(b) {
    const g = S.groups.find((x) => x.id === b.dataset.g); if (!g) return;
    document.querySelectorAll('.veil').forEach((x) => x.remove());
    modal(h`<h2>Delete “${g.name}”?</h2><p class="soft">The group is removed. The ${g.count} ${g.count === 1 ? 'entry' : 'entries'} in it stay in your vault and become Ungrouped. Nothing is deleted.</p>${foot('Delete group', 'bad')}`, async () => { await call('groupRemove', g.id); if (S.group === g.id) S.group = ''; close(); await refresh(); render(); toast('Group deleted'); });
  },
  async edit(b) { const a = await call('full', b.dataset.id); S.sel = a.id; S.focus = b.dataset.f; S.edit = { ...a, tags: (a.tags || []).join(', ') }; drawer(); },
  canceledit() { S.edit = null; S.shown = {}; drawer(); },
  open(b) { S.sel = b.dataset.id; S.edit = null; S.shown = {}; mark(); drawer(); $('.drawer [data-act=close]').focus(); },
  close,
  async view(b) { await call('setPref', 'view', b.dataset.v); await refresh(); render(); },
  tag(b) { S.tag = b.dataset.t; render(); },
  async fav(b) { const a = S.accounts.find((x) => x.id === b.dataset.id); await call('save', { id: a.id, fav: !a.fav }); await refresh(); render(); },
  async copy(b) { const r = await call('copy', b.dataset.id, b.dataset.f); toast(`${COPIED[b.dataset.f]} copied${r.secret ? '. Clears in 30 seconds' : ''}`); },
  async reveal(b) { const f = b.dataset.f; if (S.shown[f]) delete S.shown[f]; else S.shown[f] = await call('reveal', S.sel, f); const y = $('.drawer .scroll').scrollTop; drawer(); $('.drawer').style.animation = 'none'; $('.drawer .scroll').scrollTop = y; $(`[data-act=reveal][data-f=${f}]`).focus(); },
  launch: (b) => call('openAccount', b.dataset.id),
  delete(b) {
    const a = S.accounts.find((x) => x.id === b.dataset.id);
    modal(h`<h2>Delete ${titleOf(a)}?</h2><p class="soft">Its passwords and notes are removed from the vault. The ${a.handle ? 'X account' : 'account'} itself is not touched.</p>${foot('Delete', 'bad')}`, async () => { await call('remove', a.id); close(); await refresh(); render(); toast('Deleted'); });
  },
  async collect(b) { startCollect(b.dataset.app, b.dataset.dir).catch((e) => toast(e.message, true)); },
  collectall: collectAll,
  plugin: () => call('showPlugin'),
  pickcsv: () => loadCsv(() => call('pickCsv')),
  async docsv() {
    const picks = [...document.querySelectorAll('input[data-k]:checked')].map((i) => { const s = $(`[data-for="${i.dataset.k}"]`); return { k: +i.dataset.k, target: s ? s.value : null, bad: s && !s.value }; });
    if (!picks.length) throw new Error('Select at least one login');
    if (picks.some((p) => p.bad)) throw new Error('Choose an account for each selected login');
    S.csv.done = await call('importCsv', picks); await refresh(); render();
  },
  async delcsv() { await call('deleteCsv'); S.csv = null; render(); toast('File deleted'); },
  closecsv() { S.csv = null; render(); },
  async theme(b) { await call('setPref', 'theme', b.dataset.v); await refresh(); render(); },
  async settouch() { try { await call('setTouch', !S.st.prefs.touch); } finally { await refresh(); render(); } },
  changepw() {
    modal(h`<h2>Change master password</h2><label class="field">Current password<input type="password" id="o"></label><label class="field">New password<input type="password" id="a"></label><label class="field">Type it again<input type="password" id="b"></label><p class="err" role="alert"></p>${foot('Change')}`, async (v) => {
      if ($('#a', v).value !== $('#b', v).value) throw new Error('The two new passwords do not match.');
      await call('changePassword', $('#o', v).value, $('#a', v).value); toast('Master password changed');
    });
  },
  async backup() { if (await call('exportBackup')) toast('Backup saved'); },
  async restore() {
    const name = await call('pickBackup'); if (!name) return;
    modal(h`<h2>Restore “${name}”</h2><p class="soft">Enter the master password this backup was made with. It becomes the vault’s password.</p><label class="field">Backup password<input type="password" id="o"></label><p class="err" role="alert"></p>${foot('Restore')}`, async (v) => { await call('restoreBackup', $('#o', v).value); S.page = 'accounts'; close(); await refresh(); render(); toast('Backup restored'); });
  },
  async merge() {
    const name = await call('pickMerge'); if (!name) return;
    modal(h`<h2>Merge “${name}”</h2><p class="soft">Enter the master password that file was made with. Its accounts are added to this vault. Where an account is already here, only blank fields are filled, so nothing is overwritten.</p><label class="field">File’s master password<input type="password" id="o"></label><p class="err" role="alert"></p>${foot('Merge')}`, async (v) => { const r = await call('mergeBackup', $('#o', v).value); close(); await refresh(); render(); toast(`${r.added} added, ${r.updated} updated`); });
  },
  showdata: () => call('showData'),
};
function mark() { for (const p of document.querySelectorAll('.pass')) p.classList.toggle('sel', !!S.sel && $('.body', p).dataset.id === S.sel); }
function close() { S.sel = S.edit = null; S.shown = {}; clearInterval(tick); layer.innerHTML = ''; mark(); }

document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) attempt(() => A[b.dataset.act](b)); });
document.addEventListener('input', (e) => { if (e.target.id === 'q') { S.q = e.target.value; put($('#list'), list()); } });
document.addEventListener('change', (e) => {
  if (e.target.id === 'autolock') attempt(async () => { await call('setPref', 'autoLock', +e.target.value); await refresh(); });
  if (e.target.dataset.for && e.target.value) $(`[data-k="${e.target.dataset.for}"]`).checked = true;
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (S.edit) A.canceledit(); else if (S.sel) close(); } });
document.addEventListener('dragover', (e) => { e.preventDefault(); const d = $('#drop'); if (d) d.classList.toggle('over', d.contains(e.target)); });
document.addEventListener('drop', (e) => { e.preventDefault(); const d = $('#drop'), f = e.dataTransfer.files[0]; if (d && f) loadCsv(() => call('readCsv', sv.pathOf(f))); });
let last = 0;
for (const ev of ['pointerdown', 'keydown', 'wheel']) document.addEventListener(ev, () => { if (S.st && S.st.unlocked && Date.now() - last > 15e3) { last = Date.now(); call('touch'); } }, { passive: true });

sv.on(async ({ type, data }) => {
  if (type === 'locked') {
    clearInterval(tick); document.querySelectorAll('.veil').forEach((v) => v.remove());
    Object.assign(S, { accounts: [], profiles: [], groups: [], group: '', sel: null, edit: null, shown: {}, csv: null, jobs: {}, running: false, q: '', tag: '', reason: data.reason });
    S.st = await call('state'); return gate();
  }
  if (!S.st || !S.st.unlocked) return;
  if (type === 'command') { if (data === 'add') return A.add(); if (S.page !== 'accounts') await A.go({ dataset: { p: 'accounts' } }); if ($('#q')) $('#q').focus(); return; }
  const j = Object.values(S.jobs).find((x) => x.n === data.n);
  if (type === 'job' && j) {
    if (data.state === 'done') { j.state = 'done'; if (j.end) j.end('done'); } else if (data.state === 'connected') j.state = 'connected';
    else if (data.state === 'signedout') { j.state = 'signedout'; if (j.end) j.end('signedout'); }
  }
  if (type === 'collected') { if (j) { j.handle = data.handle; j.state = 'saved'; } toast(`${data.isNew ? 'Saved' : 'Updated'} @${data.handle}`); }
  await refresh();
  // Never redraw under someone who is typing.
  if (!S.edit && !(S.page === 'import' && S.csv) && document.activeElement.id !== 'q') { render(); if (S.sel && !Object.keys(S.shown).length) drawer(); }
});
refresh().then(render);
