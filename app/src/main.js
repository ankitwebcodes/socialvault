'use strict';
const { app, BrowserWindow, ipcMain, dialog, clipboard, shell, session, safeStorage, systemPreferences, powerMonitor, nativeTheme, Menu } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Vault, SECRET_FIELDS, writeAtomic } = require('./vault');
const { profiles, openIn } = require('./browsers');
const { Bridge } = require('./bridge');
const totp = require('./totp');
const csv = require('./csv');

if (!app.requestSingleInstanceLock()) app.quit();
app.setName('SocialVault');

let win, vault, bridge, lockTimer, clipTimer, pendingCsv = null, bridgeError = '';
const dir = app.getPath('userData');
const prefsFile = path.join(dir, 'prefs.json');
const prefs = { theme: 'system', autoLock: 10, view: 'cards', touchKey: '', ...readPrefs() };
function readPrefs() { try { return JSON.parse(fs.readFileSync(prefsFile, 'utf8')); } catch { return {}; } }
const savePrefs = () => writeAtomic(prefsFile, JSON.stringify(prefs));

const emit = (type, data) => { if (win && !win.isDestroyed()) win.webContents.send('event', { type, data }); };
const PLUGIN_DIR = path.join(os.homedir(), 'SocialVault', 'Browser Plugin');
function installPlugin() {
  try { fs.cpSync(path.join(__dirname, '..', 'plugin'), PLUGIN_DIR, { recursive: true }); } catch (e) { console.error('Plugin copy failed:', e.message); }
}
const showPlugin = () => { installPlugin(); shell.showItemInFolder(PLUGIN_DIR); };

function touch() {
  clearTimeout(lockTimer);
  if (vault.unlocked && prefs.autoLock > 0) lockTimer = setTimeout(() => lock('Locked because you were away'), prefs.autoLock * 60e3);
}
function lock(reason = '') {
  if (!vault.unlocked) return;
  vault.lock(); pendingCsv = null; clearTimeout(lockTimer); clearClip();
  emit('locked', { reason });
}
let clipped = '';
function clearClip() { clearTimeout(clipTimer); if (clipped && clipboard.readText() === clipped) clipboard.clear(); clipped = ''; }

const canTouch = () => process.platform === 'darwin' && systemPreferences.canPromptTouchID() && safeStorage.isEncryptionAvailable();
const state = () => ({
  exists: vault.exists(), unlocked: vault.unlocked, platform: process.platform, bridgeError,
  prefs: { theme: prefs.theme, autoLock: prefs.autoLock, view: prefs.view, touch: !!prefs.touchKey }, canTouch: canTouch(),
});

const api = {
  state,
  async create(pw) { await vault.create(pw); touch(); },
  async unlock(pw) { await vault.unlock(pw); touch(); },
  async unlockTouch() {
    if (!prefs.touchKey) throw new Error('Touch ID is not set up');
    try { await systemPreferences.promptTouchID('unlock your vault'); } catch { throw new Error('Touch ID was cancelled. Use your master password.'); }
    let key;
    try { key = Buffer.from(safeStorage.decryptString(Buffer.from(prefs.touchKey, 'base64')), 'base64'); vault.unlockWithKey(key); }
    catch { vault.lock(); prefs.touchKey = ''; savePrefs(); throw new Error('Touch ID needs to be turned on again. Use your master password.'); }
    touch();
  },
  lock: () => lock(),
  touch,
  accounts: () => vault.list(),
  full: (id) => ({ ...vault.get(id) }),
  reveal(id, f) { if (!SECRET_FIELDS.includes(f)) throw new Error('Unknown field'); return vault.get(id)[f] || ''; },
  code: (id) => totp.code(vault.get(id).totp),
  copy(id, f) {
    const a = vault.get(id);
    const v = f === 'code' ? (totp.code(a.totp) || {}).code : [...SECRET_FIELDS, 'handle', 'email', 'phone', 'recoveryEmail', 'notes'].includes(f) ? a[f] : '';
    if (!v) throw new Error('Nothing to copy');
    clearClip(); clipboard.writeText(v);
    const secret = f === 'code' || SECRET_FIELDS.includes(f);
    if (secret) { clipped = v; clipTimer = setTimeout(clearClip, 30e3); }
    return { secret };
  },
  save(input) {
    if (input.totp && !totp.code(input.totp)) throw new Error('That 2FA setup key does not look right. It uses only letters and the numbers 2 to 7.');
    return vault.upsert(input);
  },
  remove: (id) => vault.remove(id),

  groups: () => vault.groups(),
  groupAdd: (name) => vault.groupAdd(name),
  groupSet: (id, patch) => vault.groupSet(id, patch),
  groupRemove: (id) => vault.groupRemove(id),
  groupOrder: (ids) => vault.groupOrder(ids),

  profiles() {
    const linked = Object.values(vault.data.clients);
    const acc = vault.data.accounts;
    return profiles().map((p) => ({
      ...p, linked: linked.some((c) => c.app === p.app && c.dir === p.dir),
      handles: acc.filter((a) => a.browser && a.browser.app === p.app && a.browser.dir === p.dir).map((a) => a.handle),
    }));
  },
  async collect(app_, dir_) {
    vault.need();
    if (bridgeError) throw new Error(bridgeError);
    const p = profiles().find((x) => x.app === app_ && x.dir === dir_);
    if (!p) throw new Error('That browser profile was not found');
    installPlugin();
    const { n, url } = bridge.newLink(p);
    await openIn(p.app, p.dir, url);
    return n;
  },
  async openAccount(id, where) {
    const a = vault.get(id);
    if (!a.browser) throw new Error('Choose a browser profile for this account first');
    await openIn(a.browser.app, a.browser.dir, where === 'mail' ? 'https://mail.google.com/' : `https://x.com/${a.handle}`);
  },
  showPlugin,

  async pickCsv() {
    vault.need();
    const r = await dialog.showOpenDialog(win, { title: 'Choose the password file', filters: [{ name: 'Password file (CSV)', extensions: ['csv'] }], properties: ['openFile'] });
    return r.canceled ? null : api.readCsv(r.filePaths[0]);
  },
  readCsv(file) {
    vault.need();
    if (typeof file !== 'string' || path.extname(file).toLowerCase() !== '.csv') throw new Error('Choose the .csv file your browser exported');
    if (fs.statSync(file).size > 20e6) throw new Error('That file is too large');
    const { logins, ignored } = csv.logins(fs.readFileSync(file, 'utf8'));
    const items = csv.plan(logins, vault.data.accounts);
    pendingCsv = { file, items };
    // The window gets no passwords, only where each one would go.
    return { name: path.basename(file), ignored, items: items.map(({ password, ...i }, k) => ({ ...i, k })) };
  },
  importCsv(picks) {
    vault.need();
    if (!pendingCsv) throw new Error('Choose the file again');
    let count = 0; const made = {};
    for (const { k, target } of picks) {
      const it = pendingCsv.items[k];
      if (!it) continue;
      let id = target || it.target;
      if (!id && it.handle && !it.unmatched) id = made[it.handle.toLowerCase()] || (made[it.handle.toLowerCase()] = vault.upsert({ handle: it.handle }));
      if (!id) continue;
      const patch = { id, [it.field]: it.password };
      if (it.unmatched && it.username.includes('@') && !vault.get(id).email) patch.email = it.username;
      vault.upsert(patch); count++;
    }
    // Emails learned above can now match mail logins that had no owner before.
    pendingCsv.items = [];
    return count;
  },
  deleteCsv() {
    if (!pendingCsv) throw new Error('The file is no longer known. Delete it in Finder.');
    fs.unlinkSync(pendingCsv.file); pendingCsv = null;
  },

  setPref(k, v) {
    if (k === 'theme' && ['system', 'light', 'dark'].includes(v)) { prefs.theme = v; nativeTheme.themeSource = v; }
    else if (k === 'autoLock' && [1, 5, 10, 30, 60, 0].includes(v)) prefs.autoLock = v;
    else if (k === 'view' && ['cards', 'table'].includes(v)) prefs.view = v;
    else throw new Error('Unknown setting');
    savePrefs(); touch();
  },
  async setTouch(on) {
    vault.need();
    if (!on) prefs.touchKey = '';
    else {
      if (!canTouch()) throw new Error('Touch ID is not available on this computer');
      await systemPreferences.promptTouchID('turn on Touch ID for your vault');
      vault.need();
      prefs.touchKey = safeStorage.encryptString(vault.key.toString('base64')).toString('base64');
    }
    savePrefs();
  },
  async changePassword(old, next) { await vault.check(old); await vault.setPassword(next); },
  async exportBackup() {
    vault.need();
    const r = await dialog.showSaveDialog(win, { title: 'Save encrypted backup', defaultPath: `SocialVault backup ${new Date().toISOString().slice(0, 10)}.svault` });
    if (r.canceled) return false;
    fs.copyFileSync(vault.file, r.filePath); return true;
  },
  async pickBackup() {
    const r = await dialog.showOpenDialog(win, { title: 'Choose a backup', filters: [{ name: 'SocialVault backup', extensions: ['svault'] }], properties: ['openFile'] });
    if (r.canceled) return null;
    api._backup = r.filePaths[0]; return path.basename(r.filePaths[0]);
  },
  async restoreBackup(pw) {
    // From the first screen (no vault yet) or while unlocked, never past a lock.
    if (vault.exists()) vault.need();
    await vault.restore(fs.readFileSync(api._backup, 'utf8'), pw);
    prefs.touchKey = ''; savePrefs(); touch();
  },
  async pickMerge() {
    vault.need();
    const r = await dialog.showOpenDialog(win, { title: 'Choose a vault or backup to merge in', filters: [{ name: 'SocialVault file', extensions: ['svault'] }], properties: ['openFile'] });
    if (r.canceled) return null;
    api._merge = r.filePaths[0]; return path.basename(r.filePaths[0]);
  },
  async mergeBackup(pw) {
    vault.need();
    const r = await vault.merge(fs.readFileSync(api._merge, 'utf8'), pw);
    touch();
    return r;
  },
  showData: () => shell.showItemInFolder(vault.file),
};

ipcMain.handle('api', async (e, name, args) => {
  if (!win || e.sender !== win.webContents || !Object.hasOwn(api, name) || typeof api[name] !== 'function') return { error: 'Not allowed' };
  if (name !== 'state') touch();
  try { return { value: await api[name](...args) }; } catch (err) { return { error: err.message }; }
});

function createWindow() {
  win = new BrowserWindow({
    width: 1240, height: 820, minWidth: 860, minHeight: 600, show: false, title: 'SocialVault',
    ...(process.platform === 'darwin' ? {} : { icon: path.join(__dirname, '..', 'icon.png') }),
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default', trafficLightPosition: { x: 20, y: 20 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0e1418' : '#e8edf0',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, devTools: !app.isPackaged, spellcheck: false },
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('closed', () => { win = null; lock(); });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

app.whenReady().then(async () => {
  nativeTheme.themeSource = prefs.theme;
  vault = new Vault(dir);
  // The window can load the app's own files and nothing else. No internet.
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|data|devtools):/.test(d.url) }));
  session.defaultSession.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  bridge = new Bridge({ vault, emit, touch, showPlugin });
  try { await bridge.start(); } catch { bridgeError = 'Another program is using the plugin connection (port 47831). Close it, then reopen SocialVault.'; }
  installPlugin();
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'Vault', submenu: [
      { label: 'Add account', accelerator: 'CmdOrCtrl+N', click: () => emit('command', 'add') },
      { label: 'Find', accelerator: 'CmdOrCtrl+F', click: () => emit('command', 'find') },
      { type: 'separator' },
      { label: 'Lock now', accelerator: 'CmdOrCtrl+L', click: () => lock() }] },
    { role: 'editMenu' }, { role: 'windowMenu' },
  ]));
  powerMonitor.on('suspend', () => lock('Locked because your computer went to sleep'));
  powerMonitor.on('lock-screen', () => lock('Locked with your screen'));
  createWindow();
  app.on('activate', () => { if (!win) createWindow(); });
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } else if (app.isReady()) createWindow(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => { if (vault) { clearClip(); vault.lock(); } });
