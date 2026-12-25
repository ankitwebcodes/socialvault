'use strict';
// Reads profile names from each browser's own "Local State" file (names and
// the signed-in Google address only), and opens a page in a chosen profile.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const home = os.homedir();
const win = process.env.LOCALAPPDATA || '';
const BROWSERS = {
  chrome: {
    name: 'Chrome',
    darwin: { data: path.join(home, 'Library/Application Support/Google/Chrome'), app: 'Google Chrome' },
    linux: { data: path.join(home, '.config/google-chrome'), bin: ['google-chrome'] },
    win32: { data: path.join(win, 'Google/Chrome/User Data'), bin: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'] },
  },
  brave: {
    name: 'Brave',
    darwin: { data: path.join(home, 'Library/Application Support/BraveSoftware/Brave-Browser'), app: 'Brave Browser' },
    linux: { data: path.join(home, '.config/BraveSoftware/Brave-Browser'), bin: ['brave-browser'] },
    win32: { data: path.join(win, 'BraveSoftware/Brave-Browser/User Data'), bin: ['C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe'] },
  },
};
const conf = (id) => BROWSERS[id] && BROWSERS[id][process.platform];

function profiles() {
  const out = [];
  for (const [id, b] of Object.entries(BROWSERS)) {
    let cache;
    try { cache = JSON.parse(fs.readFileSync(path.join(conf(id).data, 'Local State'), 'utf8')).profile.info_cache; } catch { continue; }
    for (const [dir, p] of Object.entries(cache || {})) {
      out.push({ app: id, browser: b.name, dir, name: p.name || dir, email: p.user_name || '' });
    }
  }
  return out.sort((a, b) => a.app.localeCompare(b.app) || a.dir.localeCompare(b.dir, undefined, { numeric: true }));
}

function openIn(app, dir, url) {
  const c = conf(app);
  if (!c || !profiles().some((p) => p.app === app && p.dir === dir)) throw new Error('That browser profile was not found on this computer');
  if (!/^(https:\/\/(x|mail\.google)\.com\/|http:\/\/127\.0\.0\.1:)/.test(url)) throw new Error('Blocked address');
  const args = [`--profile-directory=${dir}`, url];
  let bin, argv = args;
  if (process.platform === 'darwin') { bin = '/usr/bin/open'; argv = ['-na', c.app, '--args', ...args]; }
  else bin = c.bin.find((b) => !b.includes(':') || fs.existsSync(b)) || c.bin[0];
  return new Promise((res, rej) => {
    const p = spawn(bin, argv, { detached: true, stdio: 'ignore' });
    p.on('error', () => rej(new Error(`Could not open ${BROWSERS[app].name}`)));
    p.on('spawn', () => { p.unref(); res(); });
  });
}
module.exports = { profiles, openIn };
