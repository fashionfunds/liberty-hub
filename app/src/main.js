const { app, BrowserWindow, ipcMain, shell, net, Menu, safeStorage } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const { execFile } = require('node:child_process');
const core = require('./core');
const config = require('./config.json');

const dev = !app.isPackaged;
const siteUrl = ((dev && process.env.HUB_SITE) || config.siteUrl || '').replace(/\/*$/, '/');
const online = siteUrl !== '/';
const menusRoot = () => path.join(app.getPath('userData'), 'menus');
const cacheFile = () => path.join(app.getPath('userData'), 'catalog-cache.json');
const fetchFn = (u, o) => net.fetch(u, o);

let win, catalog = [], hub = core.cleanHub({}), fresh = false;
const busy = new Map();

const run = (cmd, args) => new Promise((ok) => execFile(cmd, args, { windowsHide: true, timeout: 8000, maxBuffer: 8e6 }, (e, out) => ok(e ? '' : out)));
async function steamPath() {
  if (dev && process.env.HUB_STEAM) return process.env.HUB_STEAM;
  if (process.platform !== 'win32') return '';
  for (const [key, name] of [['HKCU\\Software\\Valve\\Steam', 'SteamPath'], ['HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath']]) {
    const m = (await run('reg', ['query', key, '/v', name])).match(/REG_SZ\s+(.+)/);
    if (m) return m[1].trim();
  }
  return '';
}

function useLists(games, hubRaw) {
  const opt = { allowHttp: dev };
  const g = core.cleanCatalog(games, { baseUrl: online ? siteUrl : '', ...opt });
  catalog = g; hub = core.cleanHub(hubRaw, opt);
}
async function loadLists() {
  if (online) {
    try {
      const get = async (f) => {
        const r = await fetchFn(`${siteUrl}${f}?t=${Date.now()}`, { signal: AbortSignal.timeout(8000) });
        if (!r.ok) throw new Error(f);
        return r.json();
      };
      const [g, h] = await Promise.all([get('games.json'), get('hub.json')]);
      useLists(g, h); fresh = true;
      fs.writeFile(cacheFile(), JSON.stringify({ g, h })).catch(() => {});
      return;
    } catch {}
  }
  fresh = false;
  if (catalog.length) return;
  if (online) try { const { g, h } = JSON.parse(await fs.readFile(cacheFile(), 'utf8')); return useLists(g, h); } catch {}
  useLists(require('./shared/games.json'), require('./shared/hub.json'));
}

async function state() {
  const sp = await steamPath();
  const installed = await core.findInstalled(sp, catalog.map((g) => g.steamAppId));
  const games = await Promise.all(catalog.map(async (g) => {
    const have = await core.installedVersion(menusRoot(), g.id);
    return { ...g, menu: g.menu && { version: g.menu.version, size: g.menu.size, notes: g.menu.notes }, onPc: installed.has(g.steamAppId), have,
      update: !!(have && g.menu && core.compareVersions(g.menu.version, have) > 0), progress: busy.get(g.id) ?? null };
  }));
  return { games, steam: !!sp, offline: online && !fresh, announcement: hub.announcement, discord: !!hub.discordUrl,
    discordLogin: hub.discordLogin, accounts: hub.accounts, sync: hub.accounts || hub.discordLogin, site: online, version: app.getVersion(), appUpdate: online && core.compareVersions(hub.version, app.getVersion()) > 0 ? hub.version : '' };
}

const find = (id) => { const g = catalog.find((x) => x.id === id); if (!g) throw new Error('That game is no longer in the hub.'); return g; };
async function requireGame(g) {
  if (!(await core.findInstalled(await steamPath(), [g.steamAppId])).has(g.steamAppId)) throw new Error(`${g.name} was not found in your Steam library on this PC. Install it, then press Rescan.`);
}
// Errors come back as plain messages the window can show.
const handle = (name, fn) => ipcMain.handle(name, async (e, ...a) => {
  if (!win || e.sender !== win.webContents) return { error: 'Not allowed.' };
  try { return { ok: await fn(...a) }; } catch (err) {
    const net_ = /^net::|fetch failed|ERR_/.test(err.message);
    return { service: net_ || err.service || err.name === 'TimeoutError' || undefined, error: net_ ? 'Could not connect. Check your internet and try again.' : err.code === 'EBUSY' || err.code === 'EPERM' ? 'The menu is still open. Close it and try again.' : err.message };
  }
});

handle('state', state);
handle('refresh', async () => { await loadLists(); return state(); });
handle('get', async (id) => {
  const g = find(id);
  await requireGame(g);
  if (busy.has(id)) return;
  busy.set(id, 0);
  try { await core.installMenu(menusRoot(), g, fetchFn, (p) => { busy.set(id, p); win?.webContents.send('progress', id, p); }); }
  finally { busy.delete(id); }
});
handle('open', async (id) => {
  const g = find(id);
  await requireGame(g);
  if (g.offlineOnly && process.platform === 'win32' && /EasyAntiCheat/i.test(await run('tasklist', ['/fo', 'csv', '/nh'])))
    throw new Error(`Anti-cheat is running, which means a game is in online mode. Close it first. ${g.menuName} is for offline play only.`);
  const err = await shell.openPath(await core.verifiedMenu(menusRoot(), id));
  if (err) throw new Error(`Windows could not open the menu: ${err}`);
});
handle('remove', (id) => core.removeMenu(menusRoot(), find(id).id));
handle('play', async (id) => {
  const g = find(id);
  if (g.offlineOnly) throw new Error(`Start ${g.name} offline yourself before opening this menu.`);
  await requireGame(g);
  await shell.openExternal(`steam://rungameid/${g.steamAppId}`);
});
handle('store', (id) => shell.openExternal(`https://store.steampowered.com/app/${find(id).steamAppId}`));
handle('link', async (which) => {
  const url = which === 'discord' ? hub.discordUrl : which === 'download' && online ? `${siteUrl}#download` : which === 'privacy' && online ? `${siteUrl}privacy.html` : '';
  if (!url) throw new Error('That link has not been added yet.');
  await shell.openExternal(url);
});
handle('entries', (kind) => core.listEntries(hub, kind, fetchFn));
handle('post', async (e) => {
  const title = String(e?.title || '').trim().slice(0, 100), t = e?.signed === true && title.length > 2 ? await token() : '';
  if (!t) return core.postEntry(hub, e, fetchFn);
  try { await core.rpc(hub, 'post_entry_signed', { p_kind: String(e.kind), p_title: title, p_body: String(e.body || '').slice(0, 1000), p_game: String(e.game || '').slice(0, 80) }, fetchFn, t); }
  catch (err) { if (err.status !== 404) throw err; await core.postEntry(hub, { ...e, name: (await core.getAccount(hub, t, fetchFn)).name }, fetchFn); }
});

// Announcements. The sign-in is kept on this PC, encrypted by Windows, and never reaches the window's code.
let login = null, poster = null, renewing = null;
const loginFile = () => path.join(app.getPath('userData'), 'team.bin');
async function keepLogin(s) {
  login = s;
  if (!s) return fs.rm(loginFile(), { force: true });
  if (safeStorage.isEncryptionAvailable()) await fs.writeFile(loginFile(), safeStorage.encryptString(s.refresh));
}
async function token() {
  if (!login) { try { login = { refresh: safeStorage.decryptString(await fs.readFile(loginFile())), until: 0 }; } catch { return ''; } }
  if (Date.now() < login.until) return login.token;
  renewing ||= core.renew(hub, login.refresh, fetchFn).then(keepLogin).finally(() => { renewing = null; });
  try { await renewing; } catch (e) {
    if (e.status >= 400 && e.status < 500 && e.status !== 429) { await keepLogin(null); poster = null; return ''; }
    throw e;
  }
  return login.token;
}
async function whoami() {
  const t = await token();
  poster = null;
  if (!t) return { account: null, poster: null };
  const [account, p, style] = await Promise.all([core.getAccount(hub, t, fetchFn), core.rpc(hub, 'my_poster', {}, fetchFn, t).catch((e) => { if (e.status === 404) return null; throw e; }), core.rpc(hub, 'my_style', {}, fetchFn, t).catch(() => '')]);
  poster = p;
  return { account, poster: p, style: typeof style === 'string' ? style : '' };
}
async function asPoster(name, body) {
  const t = await token();
  if (!t) throw new Error('Sign in again to do that.');
  return core.rpc(hub, name, body, fetchFn, t);
}
let device;
async function deviceId() {
  const f = path.join(app.getPath('userData'), 'device-id');
  if (!device) try { device = (await fs.readFile(f, 'utf8')).trim(); } catch {}
  if (!/^[0-9a-f-]{36}$/.test(device || '')) await fs.writeFile(f, device = crypto.randomUUID());
  return device;
}
handle('news', () => core.listAnnouncements(hub, fetchFn));
handle('newsLatest', () => core.latestAnnouncement(hub, fetchFn));
handle('heart', async (id, on) => core.rpc(hub, 'heart_announcement', { p_id: Number(id), p_device: await deviceId(), p_on: on === true }, fetchFn));
handle('me', whoami);
handle('signIn', async (email, password) => {
  await keepLogin(await core.signIn(hub, email, password, fetchFn));
  const me = await whoami();
  if (!me.poster) { await keepLogin(null); throw new Error('That account is not on the list of people who can post.'); }
  return me;
});
handle('createAccount', async (name, password) => { await keepLogin(await core.createAccount(hub, name, password, fetchFn)); return whoami(); });
handle('nameSignIn', async (name, password) => { await keepLogin(await core.nameSignIn(hub, name, password, fetchFn)); return whoami(); });
handle('signOut', async () => { poster = null; await keepLogin(null); });
const PORT = 47821;
const openUrl = (u) => (dev && process.env.HUB_OPEN ? fetchFn(u).catch(() => {}) : shell.openExternal(u));
let waiting = null;
handle('discordSignIn', async () => {
  if (!hub.discordLogin) throw new Error('Discord sign-in is not switched on yet.');
  waiting?.stop();
  const { verifier, url } = core.startPkce(hub, `http://127.0.0.1:${PORT}/done`);
  const code = await new Promise((ok, no) => {
    const page = (t) => `<!DOCTYPE html><meta charset="utf-8"><title>Liberty Hub</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#3a3e44;color:#fff;font:600 22px system-ui;text-align:center">${t}</body>`;
    const server = http.createServer((q, a) => {
      const u = new URL(q.url, 'http://127.0.0.1');
      if (q.method !== 'GET' || u.pathname !== '/done' || !(u.searchParams.has('code') || u.searchParams.has('error'))) { a.writeHead(404).end(); return; }
      const c = u.searchParams.get('code');
      a.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' }).end(page(c ? 'Almost there. You can close this tab and go back to Liberty Hub.' : 'Sign-in was cancelled. You can close this tab.'));
      stop(); c ? ok(c) : no(new Error('Sign-in was cancelled.'));
    });
    const timer = setTimeout(() => { stop(); no(new Error('Sign-in took too long. Try again.')); }, 300000);
    const stop = () => { clearTimeout(timer); server.close(); if (waiting?.stop === cancel) waiting = null; };
    const cancel = () => { stop(); no(new Error('Sign-in was started again.')); };
    waiting = { stop: cancel };
    server.on('error', () => { stop(); no(new Error('Sign-in could not start. Close other copies of the hub and try again.')); });
    server.listen(PORT, '127.0.0.1', () => openUrl(url));
  });
  await keepLogin(await core.finishPkce(hub, code, verifier, fetchFn));
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  return whoami();
});
async function asUser(fn) {
  const t = await token();
  if (!t) throw new Error('Sign in first.');
  return fn(t);
}
handle('setName', (name) => asUser((t) => core.setName(hub, t, name, fetchFn)));
handle('deleteAccount', () => asUser(async (t) => { await core.rpc(hub, 'delete_account', {}, fetchFn, t); await keepLogin(null); poster = null; }));
// Open Chat and name colors. The database checks every one of these again.
handle('chatRead', (rev) => asUser(async (t) => {
  try { const r = await core.rpc(hub, 'chat_read', { p_rev: Number(rev) || 0 }, fetchFn, t); return { connected: true, role: r.role, rev: r.rev, messages: r.messages }; }
  catch (e) { if (e.status === 404) return { connected: false }; throw e; }
}));
handle('chatTop', () => asUser((t) => core.rpc(hub, 'chat_top', {}, fetchFn, t)));
const chatOn = (fn) => asUser(async (t) => { try { return await fn(t); } catch (e) { if (e.status === 404) throw new Error('This is not switched on yet.'); throw e; } });
handle('chatSend', (body) => chatOn((t) => core.rpc(hub, 'chat_send', { p_body: String(body || '').slice(0, 500) }, fetchFn, t)));
handle('chatRemove', (id) => chatOn((t) => core.rpc(hub, 'chat_remove', { p_id: Number(id) }, fetchFn, t)));
handle('chatMod', (name, on) => chatOn((t) => core.rpc(hub, 'chat_mod', { p_name: String(name || ''), p_on: on === true }, fetchFn, t)));
handle('chatBlock', (name, on, wipe) => chatOn((t) => core.rpc(hub, 'chat_block', { p_name: String(name || ''), p_on: on === true, p_wipe: wipe === true }, fetchFn, t)));
handle('chatPeople', () => chatOn((t) => core.rpc(hub, 'chat_people', {}, fetchFn, t)));
handle('saveStyle', (style) => chatOn((t) => core.rpc(hub, 'save_style', { p_style: String(style || '') || null }, fetchFn, t)));
// The strip behind the minimize and close buttons follows the theme.
handle('titleBar', (color, symbolColor) => {
  if (![color, symbolColor].every((c) => /^#[0-9a-f]{6}$/.test(c))) return;
  win.setBackgroundColor(color);
  if (process.platform === 'win32') win.setTitleBarOverlay({ color, symbolColor, height: 56 });
});
handle('favorites', () => asUser(async (t) => (await core.callApi(hub, '/rest/v1/favorites?select=games', fetchFn, { token: t }))?.[0]?.games || []));
handle('saveFavorites', (ids) => asUser((t) => core.rpc(hub, 'save_favorites', { p_games: (Array.isArray(ids) ? ids : []).filter((x) => typeof x === 'string').slice(0, 200) }, fetchFn, t)));

// Saved configs: a copy of the menu's own settings file.
const localData = () => (dev && process.env.HUB_LOCAL) || process.env.LOCALAPPDATA || '';
function settingsFile(g) {
  if (!g.settingsFolder || !localData()) throw new Error('This menu does not support saved configs yet.');
  return path.join(localData(), g.settingsFolder, 'settings.txt');
}
handle('configs', (id) => asUser((t) => core.callApi(hub, `/rest/v1/configs?select=id,name,updated_at&game=eq.${find(id).id}&order=updated_at.desc`, fetchFn, { token: t })));
handle('saveConfig', (id, name) => asUser(async (t) => {
  const g = find(id), n = String(name || '').trim().slice(0, 40);
  if (!n) throw new Error('Give the config a name.');
  let raw = '';
  try { raw = await fs.readFile(settingsFile(g), 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const data = core.cleanSettings(raw);
  if (!data) throw new Error(`Open ${g.menuName} and change something first, so there are settings to save.`);
  await core.rpc(hub, 'save_config', { p_game: g.id, p_name: n, p_data: data }, fetchFn, t);
}));
handle('loadConfig', (id, config) => asUser(async (t) => {
  const g = find(id), file = settingsFile(g);
  if (process.platform === 'win32') {
    const on = (await run('tasklist', ['/fo', 'csv', '/nh'])).toLowerCase();
    if (on.includes(`"${g.id}-menu.exe"`) || on.includes(`"${g.settingsFolder.toLowerCase()}.exe"`)) throw new Error(`Close ${g.menuName} first, then load the config.`);
  }
  const row = (await core.callApi(hub, `/rest/v1/configs?select=data&id=eq.${Number(config)}&game=eq.${g.id}`, fetchFn, { token: t }))?.[0];
  const data = core.cleanSettings(row?.data);
  if (!data) throw new Error('That config could not be found.');
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.copyFile(file, path.join(path.dirname(file), 'settings-before-load.txt')).catch(() => {});
  await fs.writeFile(file + '.new', data);
  await fs.rename(file + '.new', file);
}));
handle('deleteConfig', (config) => asUser((t) => core.callApi(hub, `/rest/v1/configs?id=eq.${Number(config)}`, fetchFn, { token: t, method: 'DELETE' })));
handle('announce', (title, body) => {
  const t = String(title || '').trim();
  if (t.length < 3) throw new Error('Write a title of at least 3 characters.');
  return asPoster('post_announcement', { p_title: t.slice(0, 100), p_body: String(body || '').slice(0, 2000) });
});
handle('unannounce', (id) => asPoster('delete_announcement', { p_id: Number(id) }));

function createWindow() {
  win = new BrowserWindow({
    width: 1080, height: 700, minWidth: 880, minHeight: 560, show: false, backgroundColor: '#3a3e44', title: 'Liberty Hub',
    icon: path.join(__dirname, 'shared', 'icon.png'),
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#3a3e44', symbolColor: '#ffffff', height: 56 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false }
  });
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  win.loadFile(path.join(__dirname, 'index.html'));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    app.setAppUserModelId('com.libertyhub.app');
    useLists(require('./shared/games.json'), require('./shared/hub.json'));
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
