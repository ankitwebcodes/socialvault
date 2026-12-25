'use strict';
// Reads the password file that Chrome and Brave export themselves.
function parse(text) {
  const rows = []; let row = [], cell = '', q = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && cell === '') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some(Boolean));
}
const MAIL = ['google.com', 'gmail.com', 'outlook.com', 'live.com', 'microsoftonline.com', 'hotmail.com', 'yahoo.com', 'proton.me', 'protonmail.com', 'zoho.com', 'zoho.in', 'icloud.com', 'apple.com', 'gmx.com', 'gmx.net', 'aol.com', 'mail.com', 'tutanota.com', 'tuta.com', 'yandex.com', 'yandex.ru', 'mail.ru', 'fastmail.com', 'rediff.com', 'hostinger.com', 'titan.email'];
const on = (host, d) => host === d || host.endsWith('.' + d);

function logins(text) {
  const rows = parse(text);
  const head = (rows.shift() || []).map((h) => h.trim().toLowerCase());
  const at = { url: head.indexOf('url'), user: head.indexOf('username'), pass: head.indexOf('password') };
  if (at.url < 0 || at.user < 0 || at.pass < 0) throw new Error('This is not a password file from Chrome or Brave');
  const out = [];
  for (const r of rows) {
    let host; try { host = new URL(r[at.url]).hostname.toLowerCase(); } catch { host = ''; }
    const username = (r[at.user] || '').trim(), password = r[at.pass] || '';
    if (!password) continue;
    const kind = on(host, 'x.com') || on(host, 'twitter.com') ? 'x' : MAIL.some((d) => on(host, d)) ? 'mail' : null;
    if (kind) out.push({ kind, host, username, password });
  }
  return { logins: out, ignored: rows.length - out.length };
}

// Decide where each login belongs. X logins with an unknown handle become new
// accounts; mail logins are only used when their address is already on one.
function plan(found, accounts) {
  const eq = (a, b) => (a || '').toLowerCase() === (b || '').toLowerCase();
  const items = [], digits = (s) => (s || '').replace(/\D/g, '');
  for (const l of found.filter((f) => f.kind === 'x').sort((a, b) => on(b.host, 'x.com') - on(a.host, 'x.com'))) {
    const u = l.username.replace(/^@/, '');
    const mail = u.includes('@'), phone = /^\+?[\d\s()-]{8,}$/.test(u);
    const hits = !u ? [] : accounts.filter((a) => (mail ? eq(a.email, u) : eq(a.handle, u) || (phone && digits(a.phone) === digits(u))));
    if (hits.length === 1) items.push({ ...l, target: hits[0].id, handle: hits[0].handle, field: 'xPassword', replaces: !!hits[0].xPassword && hits[0].xPassword !== l.password, same: hits[0].xPassword === l.password });
    else if (!hits.length && /^\w{1,20}$/.test(u) && !phone) items.push({ ...l, target: null, handle: u, field: 'xPassword' });
    else items.push({ ...l, target: null, handle: '', field: 'xPassword', unmatched: true });
  }
  for (const l of found.filter((f) => f.kind === 'mail')) {
    for (const a of accounts.filter((x) => l.username && eq(x.email, l.username))) {
      items.push({ ...l, target: a.id, handle: a.handle, field: 'emailPassword', replaces: !!a.emailPassword && a.emailPassword !== l.password, same: a.emailPassword === l.password });
    }
  }
  // The same login is often saved for both x.com and twitter.com. Keep one row
  // per password, and pre-select only the first when the passwords differ.
  const seen = new Set(), first = new Set();
  return items.filter((i) => {
    const slot = i.unmatched ? `?${i.username}` : `${(i.handle || '').toLowerCase()}|${i.field}`;
    if (seen.has(`${slot}|${i.password}`)) return false;
    seen.add(`${slot}|${i.password}`);
    i.conflict = first.has(slot) && !i.unmatched;
    first.add(slot);
    return true;
  });
}
module.exports = { logins, plan };
