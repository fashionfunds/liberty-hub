const { contextBridge, ipcRenderer } = require('electron');
const call = async (name, ...a) => {
  const r = await ipcRenderer.invoke(name, ...a);
  if (r.error) throw Object.assign(new Error(r.error), { service: r.service });
  return r.ok;
};
const api = {};
for (const n of ['state', 'refresh', 'get', 'open', 'remove', 'play', 'store', 'link', 'entries', 'post', 'news', 'newsLatest', 'heart', 'me', 'signIn', 'signOut', 'createAccount', 'nameSignIn', 'announce', 'unannounce', 'discordSignIn', 'setName', 'deleteAccount', 'favorites', 'saveFavorites', 'configs', 'saveConfig', 'loadConfig', 'deleteConfig', 'chatRead', 'chatTop', 'chatSend', 'chatRemove', 'chatMod', 'chatBlock', 'chatPeople', 'saveStyle', 'titleBar']) api[n] = (...a) => call(n, ...a).then((v) => ({ v }), (e) => ({ error: e.message, service: e.service }));
api.onProgress = (fn) => ipcRenderer.on('progress', (_e, id, p) => fn(id, p));
contextBridge.exposeInMainWorld('hub', api);
