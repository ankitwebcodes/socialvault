'use strict';
// The only door into the app: a server on 127.0.0.1 that the browser plugin
// talks to. It accepts details and never hands out a password.
const http = require('http');
const crypto = require('crypto');
const { linkPage } = require('./link-page');

const PORT = 47831;
const ORIGIN = 'chrome-extension://lojakghllciklgmngelmbdmoddjbpmmd';
const LINK_TTL = 15 * 60e3;
const hash = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

class Bridge {
  constructor({ vault, emit, touch, showPlugin }) {
    Object.assign(this, { vault, emit, touch, showPlugin });
    this.links = new Map();
  }
  start() {
    this.server = http.createServer((q, r) => this.handle(q, r).catch((e) => this.json(r, e.status || 400, { error: e.message })));
    return new Promise((res, rej) => { this.server.once('error', rej); this.server.listen(PORT, '127.0.0.1', res); });
  }
  newLink(profile) {
    for (const [k, l] of this.links) if (l.expires < Date.now()) this.links.delete(k);
    const n = crypto.randomBytes(24).toString('base64url');
    this.links.set(n, { profile, expires: Date.now() + LINK_TTL });
    return { n, url: `http://127.0.0.1:${PORT}/link?n=${n}` };
  }
  link(n) { const l = this.links.get(String(n)); return l && l.expires > Date.now() ? l : null; }
  json(r, status, body) { r.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); r.end(JSON.stringify(body)); }

  async body(q) {
    let size = 0; const parts = [];
    for await (const c of q) { size += c.length; if (size > 1e6) throw new Error('Too large'); parts.push(c); }
    const v = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}');
    if (!v || typeof v !== 'object') throw new Error('Bad request');
    return v;
  }
  async handle(q, r) {
    // A web page that points its own domain at 127.0.0.1 fails this check.
    if (q.headers.host !== `127.0.0.1:${PORT}`) return this.json(r, 403, { error: 'Forbidden' });
    const url = new URL(q.url, `http://127.0.0.1:${PORT}`);
    if (q.method === 'GET' && url.pathname === '/link') {
      const l = this.link(url.searchParams.get('n'));
      const nonce = crypto.randomBytes(16).toString('base64');
      r.writeHead(l ? 200 : 410, {
        'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
        'content-security-policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'`,
      });
      return r.end(linkPage(l && l.profile, nonce));
    }
    if (q.method !== 'POST') return this.json(r, 404, { error: 'Not found' });

    // The connect page's own "show me the folder" button.
    if (url.pathname === '/page/folder') {
      if (q.headers.origin !== `http://127.0.0.1:${PORT}`) return this.json(r, 403, { error: 'Forbidden' });
      if (!this.link((await this.body(q)).n)) return this.json(r, 410, { error: 'Expired' });
      this.showPlugin();
      return this.json(r, 200, { ok: true });
    }

    if (q.headers.origin !== ORIGIN) return this.json(r, 403, { error: 'Forbidden' });
    const b = await this.body(q);
    if (!this.vault.unlocked) return this.json(r, 423, { error: 'Unlock SocialVault first' });
    const clients = this.vault.data.clients;

    if (url.pathname === '/api/pair') {
      const l = this.link(b.n);
      if (!l) return this.json(r, 410, { error: 'This link expired. Click Collect in SocialVault again.' });
      const p = l.profile, token = crypto.randomBytes(32).toString('base64url');
      if (l.used) return this.json(r, 409, { error: 'This link was already used. Click Collect in SocialVault again.' });
      l.used = true;
      for (const [k, c] of Object.entries(clients)) if (c.app === p.app && c.dir === p.dir) delete clients[k];
      clients[hash(token)] = { app: p.app, dir: p.dir, name: p.name, at: Date.now() };
      this.vault.save(); this.touch();
      this.emit('job', { n: b.n, state: 'connected' });
      return this.json(r, 200, { token, profile: { name: p.name, browser: p.browser } });
    }

    const me = clients[hash(b.token)];
    if (!me) return this.json(r, 401, { error: 'Connect this profile from SocialVault' });
    if (url.pathname === '/api/status') {
      const a = b.handle ? this.vault.find({ handle: String(b.handle) }) : null;
      return this.json(r, 200, { saved: !!a, has: a ? { xPassword: !!a.xPassword, email: !!a.email, emailPassword: !!a.emailPassword } : {} });
    }
    if (url.pathname === '/api/collect') {
      const p = (b.n && this.links.get(b.n) || {}).profile;
      const res = this.vault.collect({ ...b.details, browserEmail: (p && p.email) || (b.details || {}).browserEmail }, me);
      this.touch();
      this.emit('collected', { ...res, profile: me.name, app: me.app, n: b.n || null });
      return this.json(r, 200, { ok: true, isNew: res.isNew });
    }
    if (url.pathname === '/api/job') {
      const state = ['done', 'signedout'].includes(b.state) ? b.state : 'working';
      this.touch();
      this.emit('job', { n: b.n, state });
      return this.json(r, 200, { ok: true });
    }
    return this.json(r, 404, { error: 'Not found' });
  }
}
module.exports = { Bridge, PORT, ORIGIN };
