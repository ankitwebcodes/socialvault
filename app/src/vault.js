'use strict';
// Encrypted vault file. A random data key encrypts the contents (AES-256-GCM);
// the master password, stretched with scrypt, encrypts only that data key.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KDF = { name: 'scrypt', N: 2 ** 17, r: 8, p: 1 };
const KEEP_BACKUPS = 10;
const SECRET_FIELDS = ['xPassword', 'emailPassword', 'totp', 'backupCodes'];
const TEXT_FIELDS = ['handle', 'name', 'email', 'phone', 'recoveryEmail', 'notes', ...SECRET_FIELDS];

const b64 = (b) => b.toString('base64');
const unb64 = (s) => Buffer.from(String(s), 'base64');

function seal(key, plain, aad) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return { iv: b64(iv), ct: b64(ct), tag: b64(c.getAuthTag()) };
}
function open(key, box, aad) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, unb64(box.iv), { authTagLength: 16 });
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(unb64(box.tag));
  return Buffer.concat([d.update(unb64(box.ct)), d.final()]);
}
function stretch(password, kdf) {
  // Bounds stop a tampered file from requesting absurd amounts of memory.
  if (kdf.name !== 'scrypt' || kdf.N > 2 ** 20 || kdf.r > 16 || kdf.p > 4) throw new Error('Unsupported vault file');
  return new Promise((res, rej) =>
    crypto.scrypt(password.normalize('NFKC'), unb64(kdf.salt), 32,
      { N: kdf.N, r: kdf.r, p: kdf.p, maxmem: 256 * kdf.N * kdf.r }, (e, k) => (e ? rej(e) : res(k))));
}
function writeAtomic(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, 'w', 0o600);
  try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}

const cleanHandle = (h) => String(h || '').trim().replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, '').replace(/^@/, '').split(/[/?#\s]/)[0].slice(0, 30);
const same = (a, b) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

class Vault {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'vault.svault');
    this.backups = path.join(dir, 'backups');
    fs.mkdirSync(this.backups, { recursive: true, mode: 0o700 });
    this.key = null; this.head = null; this.data = null;
  }
  exists() { return fs.existsSync(this.file); }
  get unlocked() { return !!this.key; }
  need() { if (!this.key) throw new Error('The vault is locked'); }

  async create(password) {
    if (this.exists()) throw new Error('A vault already exists');
    this.key = crypto.randomBytes(32);
    this.data = { accounts: [], clients: {}, groups: [] };
    await this.setPassword(password);
  }
  async setPassword(password) {
    this.need();
    if (String(password).length < 8) throw new Error('Use at least 8 characters');
    const kdf = { ...KDF, salt: b64(crypto.randomBytes(16)) };
    const kek = await stretch(password, kdf);
    this.head = { v: 1, app: 'socialvault', kdf, wrap: seal(kek, this.key, 'socialvault:key:1') };
    kek.fill(0);
    this.save();
  }
  static async decrypt(raw, password) {
    let f;
    try { f = JSON.parse(raw); } catch { throw new Error('That is not a SocialVault file'); }
    if (f.app !== 'socialvault' || f.v !== 1) throw new Error('That is not a SocialVault file');
    const kek = await stretch(password, f.kdf);
    let key;
    try { key = open(kek, f.wrap, 'socialvault:key:1'); } catch { throw new Error('Wrong master password'); }
    return { key, ...Vault.withKey(f, key) };
  }
  static withKey(f, key) {
    const data = JSON.parse(open(key, f.data, 'socialvault:data:1').toString('utf8'));
    return { head: { v: f.v, app: f.app, kdf: f.kdf, wrap: f.wrap }, data: Vault.norm(data) };
  }
  // Older vaults predate groups; fill the shape in so every path can rely on it.
  static norm(data) {
    if (!data || typeof data !== 'object') throw new Error('Damaged vault contents');
    if (!Array.isArray(data.accounts)) data.accounts = [];
    if (!data.clients || typeof data.clients !== 'object') data.clients = {};
    data.groups = Array.isArray(data.groups) ? data.groups.filter((g) => g && g.id) : [];
    return data;
  }
  async unlock(password) { Object.assign(this, await Vault.decrypt(fs.readFileSync(this.file, 'utf8'), password)); }
  unlockWithKey(key) { Object.assign(this, { key, ...Vault.withKey(JSON.parse(fs.readFileSync(this.file, 'utf8')), key) }); }
  async check(password) { (await Vault.decrypt(fs.readFileSync(this.file, 'utf8'), password)).key.fill(0); }
  lock() { if (this.key) this.key.fill(0); this.key = this.data = this.head = null; }

  save() {
    this.need();
    const text = JSON.stringify({ ...this.head, data: seal(this.key, Buffer.from(JSON.stringify(this.data)), 'socialvault:data:1') });
    this.backup();
    writeAtomic(this.file, text);
  }
  // One encrypted copy per day, newest ten kept.
  backup(tag = new Date().toISOString().slice(0, 10)) {
    if (!this.exists()) return;
    const to = path.join(this.backups, `vault-${tag}.svault`);
    if (fs.existsSync(to)) return;
    fs.copyFileSync(this.file, to); fs.chmodSync(to, 0o600);
    const old = fs.readdirSync(this.backups).filter((n) => /^vault-\d{4}-\d\d-\d\d\.svault$/.test(n)).sort().slice(0, -KEEP_BACKUPS);
    for (const n of old) fs.unlinkSync(path.join(this.backups, n));
  }
  async restore(raw, password) {
    const next = await Vault.decrypt(raw, password);
    this.backup(`before-restore-${Date.now()}`);
    this.lock();
    Object.assign(this, next);
    this.save();
  }
  // Bring accounts in from another vault file without replacing this one. New
  // accounts are added; for ones already here, only empty fields are filled, so
  // nothing already in this vault is overwritten.
  async merge(raw, password) {
    this.need();
    const other = await Vault.decrypt(raw, password);
    let added = 0, updated = 0;
    const FILL = [...SECRET_FIELDS, 'name', 'email', 'phone', 'recoveryEmail', 'avatar', 'xid', 'followers', 'browser', 'collectedAt'];
    // Carry folders across by name, making one here if it is new.
    const oName = new Map(other.data.groups.map((g) => [g.id, g.name]));
    const groupByName = (name) => {
      if (!name) return null;
      let g = this.data.groups.find((x) => x.name.toLowerCase() === String(name).toLowerCase());
      if (!g) { g = { id: crypto.randomUUID(), name: String(name).slice(0, 40), color: this.data.groups.length % 8 }; this.data.groups.push(g); }
      return g.id;
    };
    for (const o of other.data.accounts) {
      let a = this.find({ handle: o.handle, xid: o.xid });
      if (!a) {
        a = { ...o, id: crypto.randomUUID(), color: this.data.accounts.length % 8, createdAt: o.createdAt || Date.now(), updatedAt: Date.now(), group: groupByName(oName.get(o.group)) };
        a.tags = Array.isArray(o.tags) ? o.tags : [];
        this.data.accounts.push(a); added++;
        continue;
      }
      if (!a.group && o.group) a.group = groupByName(oName.get(o.group));
      let changed = false;
      for (const f of FILL) if ((a[f] === undefined || a[f] === '' || a[f] === null) && o[f] != null && o[f] !== '') { a[f] = o[f]; changed = true; }
      if (a.email && a.emailGuess && o.email && !o.emailGuess) { a.email = o.email; a.emailGuess = false; changed = true; }
      const tags = [...new Set([...(a.tags || []), ...(o.tags || [])])].slice(0, 12);
      if (tags.length !== (a.tags || []).length) { a.tags = tags; changed = true; }
      if (changed) { a.updatedAt = Date.now(); updated++; }
    }
    other.key.fill(0);
    this.save();
    return { added, updated };
  }

  // What the window may hold: everything except the secrets themselves.
  list() {
    this.need();
    return this.data.accounts.map((a) => {
      const o = { ...a, has: {} };
      for (const f of SECRET_FIELDS) { o.has[f] = !!a[f]; delete o[f]; }
      return o;
    });
  }
  get(id) { this.need(); const a = this.data.accounts.find((x) => x.id === id); if (!a) throw new Error('Account not found'); return a; }
  find({ handle, xid }) {
    this.need();
    return this.data.accounts.find((a) => (xid && a.xid === xid) || same(a.handle, handle));
  }
  _apply(a, input) {
    for (const f of TEXT_FIELDS) if (typeof input[f] === 'string') a[f] = input[f].slice(0, 10000);
    a.handle = cleanHandle(a.handle);
    if (Array.isArray(input.tags)) a.tags = [...new Set(input.tags.map((t) => String(t).trim().slice(0, 30)).filter(Boolean))].slice(0, 12);
    if ('browser' in input) a.browser = input.browser && input.browser.app ? { app: String(input.browser.app), dir: String(input.browser.dir) } : null;
    if ('group' in input) a.group = this.data.groups.some((g) => g.id === input.group) ? input.group : null;
    if (typeof input.fav === 'boolean') a.fav = input.fav;
    a.updatedAt = Date.now();
  }
  upsert(input) {
    this.need();
    let a = input.id ? this.get(input.id) : null;
    const h = cleanHandle('handle' in input ? input.handle : a && a.handle);
    const name = String(('name' in input ? input.name : a && a.name) || '').trim();
    // An entry can be an X account (has a username) or any other login (has a
    // name instead), so one of the two is enough.
    if (!h && !name) throw new Error('Add an X username or a name');
    if (h) {
      const clash = this.data.accounts.find((x) => x !== a && same(x.handle, h));
      if (clash) throw new Error(`@${h} is already in your vault`);
    }
    if (!a) {
      a = { id: crypto.randomUUID(), tags: [], color: this.data.accounts.length % 8, createdAt: Date.now(), group: this.data.groups.some((g) => g.id === input.group) ? input.group : null };
      this.data.accounts.push(a);
    }
    if ('email' in input && input.email !== a.email) a.emailGuess = false;
    this._apply(a, input);
    this.save();
    return a.id;
  }
  remove(id) { this.get(id); this.data.accounts = this.data.accounts.filter((a) => a.id !== id); this.save(); }

  // Groups are the user's own folders. An account carries at most one group id;
  // a deleted group just leaves its accounts ungrouped.
  groups() { this.need(); return this.data.groups.map((g) => ({ ...g, count: this.data.accounts.filter((a) => a.group === g.id).length })); }
  groupAdd(name) {
    this.need();
    const n = String(name || '').trim().slice(0, 40);
    if (!n) throw new Error('Name the group');
    if (this.data.groups.length >= 60) throw new Error('That is a lot of groups already');
    const id = crypto.randomUUID();
    this.data.groups.push({ id, name: n, color: this.data.groups.length % 8 });
    this.save();
    return id;
  }
  groupSet(id, patch) {
    this.need();
    const g = this.data.groups.find((x) => x.id === id);
    if (!g) throw new Error('Group not found');
    if (typeof patch.name === 'string') { const n = patch.name.trim().slice(0, 40); if (!n) throw new Error('Name the group'); g.name = n; }
    if (Number.isInteger(patch.color)) g.color = ((patch.color % 8) + 8) % 8;
    this.save();
  }
  groupRemove(id) {
    this.need();
    if (!this.data.groups.some((g) => g.id === id)) return;
    this.data.groups = this.data.groups.filter((g) => g.id !== id);
    for (const a of this.data.accounts) if (a.group === id) a.group = null;
    this.save();
  }
  groupOrder(ids) {
    this.need();
    const map = new Map(this.data.groups.map((g) => [g.id, g]));
    const next = ids.map((i) => map.get(i)).filter(Boolean);
    if (next.length === this.data.groups.length) { this.data.groups = next; this.save(); }
  }

  // From the plugin. Automatic details only fill gaps; things the person typed
  // into the plugin's form (`typed`) do replace what is stored.
  collect(d, browser) {
    this.need();
    const handle = cleanHandle(d.handle);
    if (!/^\w{1,20}$/.test(handle)) throw new Error('No X username found');
    let a = this.find({ handle, xid: d.xid });
    const isNew = !a;
    if (!a) {
      a = { id: crypto.randomUUID(), tags: [], color: this.data.accounts.length % 8, createdAt: Date.now() };
      this.data.accounts.push(a);
    }
    a.handle = handle;
    const str = (v, n = 200) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
    if (/^\d{1,25}$/.test(d.xid || '')) a.xid = d.xid;
    if (str(d.name)) a.name = str(d.name);
    if (/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(d.avatar || '') && d.avatar.length < 300000) a.avatar = d.avatar;
    if (Number.isFinite(d.followers)) a.followers = d.followers;
    if (str(d.email) && (!a.email || a.emailGuess)) { a.email = str(d.email); a.emailGuess = false; }
    else if (!a.email && str(d.browserEmail)) { a.email = str(d.browserEmail); a.emailGuess = true; }
    if (!a.phone && str(d.phone)) a.phone = str(d.phone, 40);
    const t = d.typed || {};
    if (str(t.email)) { a.email = str(t.email); a.emailGuess = false; }
    if (str(t.notes, 5000)) a.notes = str(t.notes, 5000);
    for (const f of ['xPassword', 'emailPassword']) if (typeof t[f] === 'string' && t[f]) a[f] = t[f].slice(0, 1000);
    a.browser = { app: browser.app, dir: browser.dir };
    a.collectedAt = a.updatedAt = Date.now();
    this.save();
    return { id: a.id, isNew, handle: a.handle };
  }
}
module.exports = { Vault, SECRET_FIELDS, cleanHandle, writeAtomic };
