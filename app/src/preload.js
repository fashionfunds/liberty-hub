const { contextBridge, ipcRenderer } = require('electron');
const call = async (name, ...a) => {
  const r = await ipcRenderer.invoke(name, ...a);
  if (r.error) throw new Error(r.error);
  return r.ok;
};
const api = {};
for (const n of ['state', 'refresh', 'get', 'open', 'remove', 'play', 'store', 'link', 'entries', 'post', 'news', 'newsLatest', 'heart', 'me', 'signIn', 'signOut', 'announce', 'unannounce', 'discordSignIn', 'setName', 'deleteAccount', 'favorites', 'saveFavorites', 'configs', 'saveConfig', 'loadConfig', 'deleteConfig']) api[n] = (...a) => call(n, ...a).then((v) => ({ v }), (e) => ({ error: e.message }));
api.onProgress = (fn) => ipcRenderer.on('progress', (_e, id, p) => fn(id, p));
contextBridge.exposeInMainWorld('hub', api);
