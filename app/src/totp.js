'use strict';
const crypto = require('crypto');
function secretOf(text) {
  let s = String(text || '').trim();
  if (/^otpauth:/i.test(s)) s = new URL(s).searchParams.get('secret') || '';
  return s.replace(/[\s-]/g, '').replace(/=+$/, '').toUpperCase();
}
function code(text, now = Date.now()) {
  const s = secretOf(text);
  if (!s || /[^A-Z2-7]/.test(s)) return null;
  let bits = '';
  for (const c of s) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from((bits.match(/.{8}/g) || []).map((b) => parseInt(b, 2)));
  if (!key.length) return null;
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(Math.floor(now / 30000)));
  const h = crypto.createHmac('sha1', key).update(msg).digest();
  const o = h[19] & 15;
  return { code: String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'), left: 30 - (Math.floor(now / 1000) % 30) };
}
module.exports = { code };
