const { app, BrowserWindow, ipcMain, shell, net, Menu, safeStorage } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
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
    site: online, version: app.getVersion(), appUpdate: online && core.compareVersions(hub.version, app.getVersion()) > 0 ? hub.version : '' };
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
    return { error: net_ ? 'Could not connect. Check your internet and try again.' : err.code === 'EBUSY' || err.code === 'EPERM' ? 'The menu is still open. Close it and try again.' : err.message };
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
  const url = which === 'discord' ? hub.discordUrl : which === 'download' && online ? `${siteUrl}#download` : '';
  if (!url) throw new Error('That link has not been added yet.');
  await shell.openExternal(url);
});
handle('entries', (kind) => core.listEntries(hub, kind, fetchFn));
handle('post', (entry) => core.postEntry(hub, entry, fetchFn));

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
  return poster = t ? await core.rpc(hub, 'my_poster', {}, fetchFn, t) : null;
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
  if (!me) { await keepLogin(null); throw new Error('That account is not on the list of people who can post.'); }
  return me;
});
handle('signOut', async () => { poster = null; await keepLogin(null); });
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
