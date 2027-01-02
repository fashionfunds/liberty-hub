// Everything here is plain Node with no Electron, so it can be tested on its own.
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const crypto = require('node:crypto');

const ID = /^[a-z0-9][a-z0-9-]{0,49}$/;
const VERSION = /^\d+(\.\d+){0,3}$/;
const SHA = /^[a-f0-9]{64}$/i;
const MAX_MENU_BYTES = 1024 * 1024 * 1024;

const lines = (v, n, max) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, n).map((x) => x.slice(0, max)) : []);
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
function httpsUrl(v, allowHttp = false) {
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || (allowHttp && u.protocol === 'http:') ? u.href : '';
  } catch { return ''; }
}

// A broken entry is skipped, so one typo in games.json never takes the whole app down.
function cleanCatalog(raw, { baseUrl = '', allowHttp = false } = {}) {
  if (!raw || !Array.isArray(raw.games)) throw new Error('The game list is not in the right format.');
  const seen = new Set();
  const games = [];
  for (const g of raw.games) {
    if (!g || !ID.test(g.id) || seen.has(g.id) || !text(g.name, 80) || !Number.isInteger(g.steamAppId) || g.steamAppId <= 0) continue;
    seen.add(g.id);
    const m = g.menu;
    const url = m && httpsUrl(m.url, allowHttp);
    const menu = m && url && VERSION.test(m.version) && SHA.test(m.sha256)
      ? { version: m.version, url, sha256: m.sha256.toLowerCase(), size: Number(m.size) || 0, notes: text(m.notes, 600) } : null;
    let image = '';
    if (g.image && typeof g.image === 'string') {
      try { image = httpsUrl(baseUrl ? new URL(g.image, baseUrl).href : g.image, allowHttp); } catch {}
    }
    games.push({
      id: g.id, name: text(g.name, 80), menuName: text(g.menuName, 80) || `${text(g.name, 70)} menu`, steamAppId: g.steamAppId,
      art: text(g.art, 30), image, summary: text(g.summary, 400),
      features: lines(g.features, 30, 160), howTo: lines(g.howTo, 10, 240), genres: lines(g.genres, 4, 30),
      offlineOnly: g.offlineOnly === true, menu, settingsFolder: /^Liberty[A-Za-z0-9]{1,30}$/.test(g.settingsFolder) ? g.settingsFolder : ''
    });
  }
  return games;
}

function cleanHub(raw, { allowHttp = false } = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    version: VERSION.test(r.version) ? r.version : '0', discordUrl: httpsUrl(r.discordUrl),
    announcement: text(r.announcement, 240), discordLogin: r.discordLogin === true, accounts: r.accounts === true,
    supabaseUrl: httpsUrl(r.supabaseUrl, allowHttp).replace(/\/+$/, ''), supabaseKey: text(r.supabaseKey, 600)
  };
}

function compareVersions(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

// Steam keeps its settings in a simple "key" "value" text format.
const vdfValues = (src, key) => [...src.matchAll(new RegExp(`"${key}"\\s+"((?:[^"\\\\]|\\\\.)*)"`, 'gi'))].map((m) => m[1].replace(/\\(.)/g, '$1'));

async function findInstalled(steamPath, appIds) {
  const found = new Set();
  if (!steamPath) return found;
  const libs = new Set([path.resolve(steamPath)]);
  try {
    const src = await fsp.readFile(path.join(steamPath, 'steamapps', 'libraryfolders.vdf'), 'utf8');
    vdfValues(src, 'path').forEach((p) => libs.add(path.resolve(p)));
  } catch {}
  await Promise.all([...libs].flatMap((lib) => appIds.map(async (id) => {
    try {
      const src = await fsp.readFile(path.join(lib, 'steamapps', `appmanifest_${id}.acf`), 'utf8');
      const flags = Number(vdfValues(src, 'StateFlags')[0]);
      const dir = vdfValues(src, 'installdir')[0];
      if ((flags & 4) && dir && fs.existsSync(path.join(lib, 'steamapps', 'common', dir))) found.add(id);
    } catch {}
  })));
  return found;
}

const menuDir = (root, game) => path.join(root, game.id);
const menuFile = (root, id, version) => path.join(root, id, version, `${id}-menu.exe`);

async function installedVersion(root, id) {
  try {
    const { version } = JSON.parse(await fsp.readFile(path.join(root, id, 'installed.json'), 'utf8'));
    if (VERSION.test(version) && fs.existsSync(menuFile(root, id, version))) return version;
  } catch {}
  return '';
}

async function hashFile(file) {
  const h = crypto.createHash('sha256');
  for await (const c of fs.createReadStream(file)) h.update(c);
  return h.digest('hex');
}

async function installMenu(root, game, fetchFn, onProgress = () => {}, signal) {
  const { menu } = game;
  if (!menu) throw new Error('This menu has not been released yet.');
  const dest = menuFile(root, game.id, menu.version);
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  const part = dest + '.part';
  try {
    const res = await fetchFn(menu.url, { signal });
    if (!res.ok || !res.body) throw new Error(`The download did not start (error ${res.status}). Try again in a few minutes.`);
    const total = Number(res.headers.get('content-length')) || menu.size;
    const hash = crypto.createHash('sha256');
    const out = await fsp.open(part, 'w');
    let got = 0, last = 0;
    try {
      for await (const chunk of res.body) {
        got += chunk.length;
        if (got > MAX_MENU_BYTES) throw new Error('The download is larger than expected, so it was stopped.');
        hash.update(chunk);
        await out.writeFile(chunk);
        const pct = total ? Math.min(99, Math.floor(got / total * 100)) : 0;
        if (pct !== last) onProgress(last = pct);
      }
    } finally { await out.close(); }
    if (hash.digest('hex') !== menu.sha256) throw new Error('The downloaded file does not match the one we published, so it was deleted. Try again, and tell us on Discord if it keeps happening.');
    await fsp.rm(dest, { force: true });
    await fsp.rename(part, dest);
    await fsp.writeFile(path.join(menuDir(root, game), 'installed.json'), JSON.stringify({ version: menu.version, sha256: menu.sha256 }));
  } catch (e) {
    await fsp.rm(part, { force: true }).catch(() => {});
    throw e;
  }
  // Clear out older versions. One that is still open just stays until next time.
  for (const d of await fsp.readdir(menuDir(root, game), { withFileTypes: true }))
    if (d.isDirectory() && d.name !== menu.version) await fsp.rm(path.join(menuDir(root, game), d.name), { recursive: true, force: true }).catch(() => {});
  onProgress(100);
  return dest;
}

// The file is checked again each time, so a swapped or damaged one is never opened.
async function verifiedMenu(root, id) {
  const version = await installedVersion(root, id);
  if (!version) throw new Error('This menu is not on your PC yet. Get it first.');
  const info = JSON.parse(await fsp.readFile(path.join(root, id, 'installed.json'), 'utf8'));
  const file = menuFile(root, id, version);
  if (await hashFile(file) !== info.sha256) throw new Error('This menu file has changed since it was downloaded. Remove it and get it again.');
  return file;
}

async function removeMenu(root, id) {
  if (!ID.test(id)) throw new Error('Unknown game.');
  await fsp.rm(path.join(root, id), { recursive: true, force: true });
}

const authHeaders = (key) => ({ apikey: key, ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}) });
// The lists with name colors. Until chat.sql has been run, null is returned and the older lists are used.
let noFeed = 0;
async function feed(hub, kind, fetchFn) {
  if (Date.now() < noFeed) return null;
  try { const v = await callApi(hub, '/rest/v1/rpc/feed', fetchFn, { body: { p_kind: kind } }); return Array.isArray(v) ? v : []; }
  catch (e) { if (e.status === 404) { noFeed = Date.now() + 60000; return null; } throw e; }
}
async function listEntries(hub, kind, fetchFn) {
  if (!['suggestion', 'issue'].includes(kind)) throw new Error('Unknown list.');
  if (!hub.supabaseUrl || !hub.supabaseKey) return { connected: false, entries: [] };
  const f = await feed(hub, kind, fetchFn);
  if (f) return { connected: true, entries: f };
  const r = await fetchFn(`${hub.supabaseUrl}/rest/v1/entries?kind=eq.${kind}&select=id,title,body,game,name,status,created_at&order=created_at.desc&limit=100`, { headers: authHeaders(hub.supabaseKey), signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('The list could not be loaded. It will try again by itself.');
  return { connected: true, entries: await r.json() };
}
async function postEntry(hub, e, fetchFn) {
  if (!hub.supabaseUrl || !hub.supabaseKey) throw new Error('Posting is not switched on yet.');
  const title = text(e?.title, 100).trim();
  if (title.length < 3) throw new Error('Write a title of at least 3 characters.');
  const r = await fetchFn(`${hub.supabaseUrl}/rest/v1/rpc/post_entry`, {
    method: 'POST', headers: { ...authHeaders(hub.supabaseKey), 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000),
    body: JSON.stringify({ p_kind: e.kind, p_title: title, p_body: text(e.body, 1000), p_game: text(e.game, 80), p_name: text(e.name, 30) })
  });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    throw new Error(t.includes('rate_limited') ? 'You have posted a lot in the last hour. Try again a bit later.' : 'That did not send. Check your connection and try again.');
  }
}

// Announcements. Reading and hearts need no account. Posting needs a signed-in person on the database's list.
const ready = (hub) => !!(hub.supabaseUrl && hub.supabaseKey);
async function callApi(hub, route, fetchFn, { body, token, method } = {}) {
  if (!ready(hub)) throw new Error('This is not switched on yet.');
  const headers = { ...authHeaders(hub.supabaseKey), ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  const r = await fetchFn(hub.supabaseUrl + route, { method: method || (body ? 'POST' : 'GET'), headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  const raw = await r.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch {}
  if (r.ok) return data;
  const err = new Error(raw.includes('rate_limited') || r.status === 429 ? 'That was a lot at once. Try again a bit later.'
    : raw.includes('chat_blocked') ? 'You were removed from the chat.' : raw.includes('chat_empty') ? 'Write something first.' : raw.includes('chat_long') ? 'That message is too long. Use 500 characters or fewer.'
    : raw.includes('no_person') ? 'There is no account with that name.' : raw.includes('is_owner') ? 'That is the owner.' : raw.includes('not_allowed') ? 'This account is not allowed to do that.' : raw.includes('too_many') ? 'You can keep 10 configs for each game. Delete one first.' : raw.includes('"gone"') ? 'That announcement was deleted.' : 'That did not work. Check your connection and try again.');
  err.status = r.status;
  err.code = text(data?.error_code || data?.code, 60);
  throw err;
}
async function listAnnouncements(hub, fetchFn) {
  if (!ready(hub)) return { connected: false, items: [] };
  const f = await feed(hub, 'news', fetchFn);
  if (f) return { connected: true, items: f };
  try { return { connected: true, items: await callApi(hub, '/rest/v1/announcements?select=id,title,body,author,hearts,created_at&order=id.desc&limit=50', fetchFn) }; }
  catch (e) { if (e.status === 404) return { connected: false, items: [] }; throw e; }
}
async function latestAnnouncement(hub, fetchFn) {
  if (!ready(hub)) return 0;
  const r = await callApi(hub, '/rest/v1/announcements?select=id&order=id.desc&limit=1', fetchFn);
  return r?.[0]?.id || 0;
}
const session = (d) => {
  if (!d?.access_token || !d.refresh_token) throw new Error('Sign-in did not work. Try again.');
  return { token: d.access_token, refresh: d.refresh_token, until: Date.now() + (Number(d.expires_in) || 3600) * 1000 - 60000 };
};
async function signIn(hub, email, password, fetchFn) {
  try { return session(await callApi(hub, '/auth/v1/token?grant_type=password', fetchFn, { body: { email: text(email, 200).trim(), password: text(password, 200) } })); }
  catch (e) { if (e.status === 400) throw new Error('That email and password do not match.'); throw e; }
}
// Discord sign-in happens in the person's own browser. The browser hands back a one-time code that only this copy of the hub can use.
function startPkce(hub, redirect) {
  const verifier = crypto.randomBytes(48).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const q = new URLSearchParams({ provider: 'discord', redirect_to: redirect, code_challenge: challenge, code_challenge_method: 's256' });
  return { verifier, url: `${hub.supabaseUrl}/auth/v1/authorize?${q}` };
}
const finishPkce = async (hub, code, verifier, fetchFn) => session(await callApi(hub, '/auth/v1/token?grant_type=pkce', fetchFn, { body: { auth_code: code, code_verifier: verifier } }));
// The display name a person picked. The email is never used as a name.
const cleanName = (v) => String(v || '').replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim();
function checkName(v) {
  const n = cleanName(v), size = [...n].length;
  if (size < 2 || size > 24) throw new Error('Use 2 to 24 characters.');
  if (!/[\p{L}\p{N}]/u.test(n)) throw new Error('Use at least one letter or number.');
  if (n.includes('@')) throw new Error('Pick a name without @, so your email stays private.');
  return n;
}
function accountFrom(u) {
  const m = u?.user_metadata || {}, good = (v) => { try { return checkName(v); } catch { return ''; } };
  const name = good(m.display_name);
  return { name, suggested: name || good(m.custom_claims?.global_name) || good(m.full_name) };
}
const getAccount = async (hub, token, fetchFn) => accountFrom(await callApi(hub, '/auth/v1/user', fetchFn, { token }));
const setName = async (hub, token, name, fetchFn) => accountFrom(await callApi(hub, '/auth/v1/user', fetchFn, { token, method: 'PUT', body: { data: { display_name: checkName(name) } } }));
// Menu settings are short "name=value" lines. Anything else is dropped.
function cleanSettings(raw) {
  const out = String(raw || '').slice(0, 32768).split(/\r?\n/).filter((l) => /^[a-zA-Z_][^\u0000-\u001f\u007f]{0,299}$/.test(l) && l.includes('=')).slice(0, 1000).join('\n');
  return out ? out + '\n' : '';
}
// Name and password accounts. The name doubles as the sign-in, so it is unique and can't be changed.
// Supabase wants something shaped like an email: this turns the name into an address that receives no mail.
const LOGIN_HOST = 'fashionfunds.github.io';
function loginName(v) {
  const n = String(v || '').trim().replace(/\s+/g, ' ');
  if (n.length < 3 || n.length > 20) throw new Error('Use 3 to 20 characters for your name.');
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9 _-]*[A-Za-z0-9])$/.test(n)) throw new Error('Use letters, numbers, spaces, - and _ in your name. Start and end with a letter or number.');
  return n;
}
const loginEmail = (name) => `${loginName(name).toLowerCase().replaceAll(' ', '.')}@${LOGIN_HOST}`;
async function createAccount(hub, name, password, fetchFn) {
  const n = loginName(name), pw = String(password || '');
  if (pw.length < 8) throw new Error('Use at least 8 characters for your password.');
  if (Buffer.byteLength(pw) > 72) throw new Error('That password is too long. Use 72 characters or fewer.');
  if (pw.toLowerCase() === n.toLowerCase()) throw new Error('Your password can\'t be the same as your name.');
  let d;
  try { d = await callApi(hub, '/auth/v1/signup', fetchFn, { body: { email: loginEmail(n), password: pw, data: { display_name: n } } }); }
  catch (e) {
    if (e.code === 'user_already_exists' || e.code === 'email_exists') throw new Error('That name is taken. Try another one.');
    if (e.code === 'weak_password') throw new Error('That password is too easy to guess. Try a longer one.');
    throw Object.assign(e, { service: true });
  }
  if (!d?.access_token) throw Object.assign(new Error('Accounts are not fully set up yet. Try again later.'), { service: true });
  return session(d);
}
async function nameSignIn(hub, name, password, fetchFn) {
  const email = loginEmail(name);
  try { return session(await callApi(hub, '/auth/v1/token?grant_type=password', fetchFn, { body: { email, password: String(password || '') } })); }
  catch (e) { if (e.code === 'invalid_credentials' || e.status === 400) throw new Error('That name and password do not match.'); throw Object.assign(e, { service: true }); }
}
const renew = async (hub, refresh, fetchFn) => session(await callApi(hub, '/auth/v1/token?grant_type=refresh_token', fetchFn, { body: { refresh_token: refresh } }));
const rpc = (hub, name, body, fetchFn, token) => callApi(hub, `/rest/v1/rpc/${name}`, fetchFn, { body, token });

module.exports = { callApi, startPkce, finishPkce, loginEmail, createAccount, nameSignIn, checkName, accountFrom, getAccount, setName, cleanSettings, listAnnouncements, latestAnnouncement, signIn, renew, rpc, cleanCatalog, cleanHub, compareVersions, findInstalled, installedVersion, installMenu, verifiedMenu, removeMenu, listEntries, postEntry, httpsUrl };
