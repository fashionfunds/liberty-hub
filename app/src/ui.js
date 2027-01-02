const $ = (s) => document.querySelector(s);
// Text always goes in as text, never as HTML, so nobody's post can run code.
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === false || v == null) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter((k) => k != null && k !== false));
  return e;
}
Look.start();
let layout = 'grid'; try { if (localStorage.getItem('layout') === 'list') layout = 'list'; } catch {}
let S = { games: [] }, view = 'news', open = '', filter = 'pc', loaded = false, toastT, seq = 0;
const main = $('#main'), q = $('#q');

function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 5000); }
function ask(t) {
  const d = $('#ask'); d.querySelector('p').textContent = t; d.returnValue = 'no'; d.showModal();
  return new Promise((r) => d.addEventListener('close', () => r(d.returnValue === 'yes'), { once: true }));
}
$('#ask').addEventListener('click', (e) => { if (e.target.value) $('#ask').close(e.target.value); });
const art = (g, c = 'art') => fillArt(h('div', { class: c }), g, c.includes('hero'));
const status = (g) => g.progress != null ? 'Downloading' : g.update ? 'Update ready' : g.have ? 'Ready to open' : !g.menu ? 'Coming soon' : g.onPc ? 'Menu available' : 'Not on this PC';

async function act(name, id, done) {
  const r = await hub[name](id);
  if (r.error) toast(r.error); else if (done) toast(done);
  await sync();
}
async function sync(full) {
  const n = ++seq;
  const r = await hub[full ? 'refresh' : 'state']();
  if (n !== seq) return;
  if (r.error) return toast(r.error);
  S = r.v; loaded = true;
  drawMine(); drawAccount(); drawUpdate();
  $('#ver').textContent = `Version ${S.version}`;
  if (view === 'games' || view === 'account') draw(true);
}
function show(v, id = '') { view = v; open = id; if (v !== 'games') q.value = ''; draw(); main.scrollTop = 0; }

function drawMine() {
  const mine = S.games.filter((g) => g.onPc).sort((a, b) => isFav(b.id) - isFav(a.id));   // favorites first
  $('#mine').replaceChildren(...(mine.length ? mine.map((g) => h('button', { class: 'mine', onclick: () => show('games', g.id) }, art(g), h('span', {}, g.name, h('small', {}, status(g)))))
    : [h('p', { class: 'dim' }, S.steam ? 'Games we offer that are installed on this PC show up here.' : 'Steam was not found on this PC. Install it, then press Rescan.')]));
}
const updateNote = () => S.appUpdate && h('div', { class: 'note' }, `Liberty Hub ${S.appUpdate} is out.`, h('button', { class: 'small', onclick: () => act('link', 'download') }, 'Get the update'));
// On Announcements only this part is refreshed, so a half-written post is never interrupted.
const drawUpdate = () => $('#update')?.replaceChildren(...[updateNote()].filter(Boolean));
function notices() {
  return [
    updateNote(),
    S.announcement && h('div', { class: 'note' }, S.announcement),
    S.offline && h('div', { class: 'note' }, 'You are offline, so this is the last saved game list.')
  ];
}
function gamesView() {
  const term = q.value.trim().toLowerCase();
  const list = S.games.filter((g) => term ? `${g.name} ${g.menuName}`.toLowerCase().includes(term) : filter === 'all' || (filter === 'fav' ? isFav(g.id) : g.onPc));
  const tab = (v, t) => h('button', { 'aria-pressed': String(filter === v), onclick: () => { filter = v; draw(); } }, t);
  const star = (g) => favStar(g, () => { drawMine(); if (filter === 'fav' && !q.value.trim()) draw(true); });
  const go = (g) => () => show('games', g.id), off = (g) => (g.onPc ? '' : ' off');
  const card = (g) => h('div', { class: 'item' }, h('button', { class: 'card' + off(g), onclick: go(g) }, art(g), h('div', { class: 't' }, h('h3', {}, g.name), h('p', {}, status(g)))), star(g));
  const line = (g) => h('div', { class: 'item' }, h('button', { class: 'line' + off(g), onclick: go(g) }, art(g), h('b', {}, g.name), h('span', { class: 'genre' }, g.genres.join(', ')), h('span', {}, status(g))), star(g));
  const pick = (v, name, icon) => { const b = h('button', { 'aria-pressed': String(layout === v), 'aria-label': name, title: name, onclick: () => { layout = v; try { localStorage.setItem('layout', v); } catch {} draw(true); } }); b.innerHTML = icon; return b; };
  const views = h('div', { class: 'tabs view' }, pick('grid', 'Grid view', '<svg viewBox="0 0 18 18"><rect x="1" y="1" width="7" height="7" rx="2"/><rect x="10" y="1" width="7" height="7" rx="2"/><rect x="1" y="10" width="7" height="7" rx="2"/><rect x="10" y="10" width="7" height="7" rx="2"/></svg>'), pick('list', 'List view', '<svg viewBox="0 0 18 18"><rect x="1" y="2" width="16" height="6" rx="2"/><rect x="1" y="10" width="16" height="6" rx="2"/></svg>'));
  const body = list.length ? h('div', { class: layout === 'list' ? 'list' : 'grid' }, list.map(layout === 'list' ? line : card))
    : !loaded ? h('div', { class: 'empty' }, 'Looking for your games')
    : term ? h('div', { class: 'empty' }, h('p', {}, `We don't have a game matching "${q.value.trim()}" yet.`), h('button', { onclick: () => show('suggestion') }, 'Suggest it'))
    : filter === 'fav' ? h('div', { class: 'empty' }, h('p', {}, 'No favorites yet. Press the star on a game to add it here.'), h('button', { onclick: () => { filter = 'all'; draw(); } }, 'See all games'))
    : h('div', { class: 'empty' }, h('p', {}, 'None of our games are installed on this PC.'), h('button', { onclick: () => { filter = 'all'; draw(); } }, 'See all games'));
  return [...notices(), h('div', { class: 'head' }, h('h1', {}, term ? 'Search results' : 'Games'), h('div', { class: 'tools' }, !term && h('div', { class: 'tabs' }, tab('pc', 'On this PC'), tab('all', 'All games'), tab('fav', 'Favorites')), views)), body];
}
function gameView(g) {
  const b = [];
  if (g.progress != null) b.push(h('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Download', 'aria-valuenow': g.progress }, h('i', { style: `width:${g.progress}%` })), h('span', { id: 'pct' }, `${g.progress}%`));
  else {
    const get = async () => { g.progress = 0; draw(true); await act('get', g.id, `${g.menuName} is ready to open.`); };
    if (!g.onPc) b.push(h('button', { onclick: () => act('store', g.id) }, 'View on Steam'));
    else {
      if (g.have) b.push(h('button', { class: g.update ? '' : 'main', onclick: async () => { if (!g.offlineOnly || await ask(`${g.menuName} is for offline play only. Using it online can get your account banned. Only continue if you are staying offline.`)) act('open', g.id, 'Opening the menu.'); } }, 'Open menu'));
      if (g.menu && (!g.have || g.update)) b.push(h('button', { class: 'main', onclick: get }, g.have ? `Update to ${g.menu.version}` : 'Activate Menu'));
      if (!g.menu && !g.have) b.push(h('button', { disabled: true }, 'Coming soon'));
      if (!g.offlineOnly) b.push(h('button', { onclick: () => act('play', g.id, `Starting ${g.name} in Steam.`) }, 'Play'));
    }
    if (g.have) b.push(h('button', { onclick: async () => { if (await ask(`If you pressed Set up in ${g.menuName}, open it and press Remove there first, so nothing is left in your game folder. Remove the menu from this PC now?`)) act('remove', g.id, 'Menu removed.'); } }, 'Remove menu'));
  }
  return [h('button', { class: 'small', onclick: () => show('games') }, 'Back to games'), art(g, 'art hero'), h('div', { class: 'stack copy' },
    h('div', {}, h('div', { class: 'title' }, h('h1', {}, g.name), favStar(g, drawMine)), h('p', { class: 'dim' }, g.menuName + (g.have ? `, version ${g.have}` : g.menu ? `, version ${g.menu.version}` : ''))),
    h('div', { class: 'row' }, b), g.summary && h('p', {}, g.summary),
    !g.onPc && h('p', { class: 'dim' }, 'You need this game installed through Steam to use its menu.'),
    g.offlineOnly && h('p', { class: 'note' }, 'Offline play only. Never go online with this menu open.'),
    g.howTo.length > 0 && h('div', {}, h('h2', {}, 'How to use it'), h('ol', {}, g.howTo.map((t) => h('li', {}, t)))),
    configsBox(g),
    g.features.length > 0 && h('div', {}, h('h2', {}, 'What it does'), h('ul', {}, g.features.map((f) => h('li', {}, f)))),
    g.menu?.notes && h('div', {}, h('h2', {}, `New in ${g.menu.version}`), h('p', {}, g.menu.notes)))];
}

const KIND = {
  suggestion: { title: 'Suggestions', intro: 'Ask for a game or a feature. Everyone can see this list.', label: 'Your suggestion', more: 'Details (optional)', send: 'Send suggestion', done: 'Suggestion sent.', none: 'No suggestions yet. Yours can be the first.' },
  issue: { title: 'Report an Issue', intro: 'Tell us what went wrong. Everyone can see this list, so check if it is already here.', label: 'What went wrong', more: 'What were you doing when it happened?', send: 'Send report', done: 'Report sent.', none: 'No issues reported.' }
};
const drafts = { suggestion: {}, issue: {} }, lists = {};
function ago(t) {
  const s = Math.max(0, (Date.now() - new Date(t)) / 1000), f = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  return s < 60 ? 'just now' : s < 3600 ? f.format(-Math.floor(s / 60), 'minute') : s < 86400 ? f.format(-Math.floor(s / 3600), 'hour') : f.format(-Math.floor(s / 86400), 'day');
}
function drawList(kind) {
  const box = $('#list'), L = lists[kind], k = KIND[kind];
  if (!box) return;
  if (!L) return box.replaceChildren(h('div', { class: 'empty' }, 'Loading'));
  const send = $('#send'); if (send) send.disabled = !L.connected;
  const rows = L.entries.map((e) => h('article', { class: 'entry' }, h('h3', {}, e.title), e.status !== 'new' && h('span', { class: 'tag' }, e.status), e.body && h('p', {}, e.body),
    h('p', { class: 'dim' }, e.style ? nameTag(e.name, e.style) : e.name || 'Anonymous', ['', e.game, ago(e.created_at)].filter((x, i) => !i || x).join(', '))));
  box.replaceChildren(...(L.error && !L.entries.length ? [h('div', { class: 'empty' }, L.error)] : !L.connected ? [h('div', { class: 'empty' }, 'This list is not switched on yet. Posting opens when the hub launches.')] : rows.length ? rows : [h('div', { class: 'empty' }, k.none)]));
}
async function poll(kind) {
  const r = await hub.entries(kind), old = lists[kind];
  if (r.error && old?.connected) return;
  lists[kind] = r.error ? { connected: true, entries: [], error: r.error } : r.v;
  if (view === kind && JSON.stringify(old) !== JSON.stringify(lists[kind])) drawList(kind);
}
function communityView(kind) {
  const k = KIND[kind], d = drafts[kind], keep = (n) => (e) => { d[n] = e.target.value; };
  const field = (tag, n, p) => { const e = h(tag, { class: 'field', name: n, oninput: keep(n), ...p }); e.value = d[n] || ''; return e; };
  const named = !!account?.name, hide = h('input', { type: 'checkbox', onchange: () => { d.hide = hide.checked; } }); hide.checked = !!d.hide;
  const sel = h('select', { class: 'field', onchange: keep('game') }, h('option', { value: '' }, kind === 'issue' ? 'The hub itself' : 'Not about a listed game'), S.games.map((g) => h('option', { value: g.name }, g.name)));
  sel.value = d.game || '';
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault(); const b = $('#send'); b.disabled = true;
    const r = await hub.post({ kind, ...d, ...(named ? { name: '', signed: !d.hide } : {}) });
    b.disabled = false;
    if (r.error) return toast(r.error);
    drafts[kind] = { name: d.name, hide: d.hide }; toast(k.done);
    if (view === kind) draw();
    poll(kind);
  } },
  h('label', { class: 'wide' }, k.label, field('input', 'title', { maxlength: 100, minlength: 3, required: true })),
  h('label', { class: 'wide' }, k.more, field('textarea', 'body', { maxlength: 1000, rows: 3 })),
  h('label', {}, 'Game', sel), named ? h('div', { class: 'postas' }, h('span', {}, 'Posting as ', nameTag(account.name, myStyle)), h('label', { class: 'tick' }, hide, 'Post without my name')) : h('label', {}, 'Name (optional)', field('input', 'name', { maxlength: 30 })),
  h('div', { class: 'wide row' }, h('button', { class: 'main', id: 'send' }, k.send)));
  return [h('div', { class: 'head' }, h('div', {}, h('h1', {}, k.title), h('p', { class: 'dim' }, k.intro))), form, h('div', { id: 'list' })];
}
// Announcements
const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(v)); } catch {} return null; };
const hearted = new Set(store('hearted') || []), hearting = new Set(), post = { title: '', body: '' };
let news = null, me = null, seen = Number(store('news-seen')) || 0;
function markSeen() { const top = news?.items[0]?.id || 0; if (top > seen) store('news-seen', seen = top); $('#dot').hidden = true; }
function megaphone() {
  const e = h('span', { class: 'mega' });
  e.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h4.200v8H5a2.500 2.500 0 0 1-2.500-2.500v-3A2.500 2.500 0 0 1 5 8zM10.600 7.700l6.600-3.800a.8.8 0 0 1 1.200.7v14.800a.8.8 0 0 1-1.200.7l-6.600-3.800zM5.600 17.400h3.300l.8 3.100a.8.8 0 0 1-.8 1H7.200a.8.8 0 0 1-.8-.6z"/><path class="wave" d="M20.300 9a4.300 4.300 0 0 1 0 6"/></svg>';
  return e;
}
function heartButton(n) {
  const b = h('button', { class: 'heart' });
  b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.300C5.500 15.400 3 12.300 3 8.800 3 6.100 5.100 4 7.700 4c1.800 0 3.400 1 4.300 2.600C12.900 5 14.500 4 16.300 4 18.900 4 21 6.100 21 8.800c0 3.500-2.500 6.600-9 11.500z"/></svg>';
  const num = h('span'); b.append(num);
  const show = () => { num.textContent = n.hearts; b.setAttribute('aria-pressed', hearted.has(n.id)); b.setAttribute('aria-label', `Heart ${n.title}, ${n.hearts} so far`); };
  b.addEventListener('click', async () => {
    if (hearting.has(n.id)) return;
    const on = !hearted.has(n.id), was = n.hearts, flip = (v) => { v ? hearted.add(n.id) : hearted.delete(n.id); store('hearted', [...hearted]); };
    hearting.add(n.id); flip(on); n.hearts = Math.max(0, was + (on ? 1 : -1)); show();
    const r = await hub.heart(n.id, on);
    hearting.delete(n.id);
    if (r.error) { flip(!on); n.hearts = was; toast(r.error); } else n.hearts = r.v;
    show();
  });
  show(); return b;
}
function drawNews() {
  const box = $('#news'); if (!box) return;
  if (!news) return box.replaceChildren(h('div', { class: 'empty' }, 'Loading'));
  const mine = (n) => me && (me.owner || n.author === me.name);
  box.replaceChildren(...(news.error && !news.items.length ? [h('div', { class: 'empty' }, news.error)] : !news.connected ? [h('div', { class: 'empty' }, 'Announcements are not switched on yet.')]
    : news.items.length ? news.items.map((n) => h('article', { class: 'note2' }, h('div', { class: 'top' }, megaphone(), h('h2', {}, n.title)), n.body ? h('p', { class: 'text' }, n.body) : h('p', { class: 'text' }),
      h('div', { class: 'foot' }, h('span', { class: 'dim' }, n.style ? nameTag(n.author, n.style) : n.author, `, ${ago(n.created_at)}`), mine(n) && h('button', { class: 'small', onclick: async () => { if (!await ask(`Delete "${n.title}" for everyone? This can't be undone.`)) return; const r = await hub.unannounce(n.id); toast(r.error || 'Announcement deleted.'); pollNews(); } }, 'Delete'), heartButton(n))))
    : [h('div', { class: 'empty' }, 'No announcements yet.')]));
}
async function pollNews() {
  const r = await hub.news(), old = news;
  if (hearting.size || (r.error && old?.connected)) return;
  news = r.error ? { connected: true, items: [], error: r.error } : r.v;
  if (view === 'news') { if (JSON.stringify(old) !== JSON.stringify(news)) drawNews(); markSeen(); }
}
async function checkNews() {
  if (view === 'news') return pollNews();
  const r = await hub.newsLatest();
  if (!r.error && r.v > seen && view !== 'news') { if ($('#dot').hidden) toast('There is a new announcement.'); $('#dot').hidden = false; }
}
function newsView() {
  const keep = (n) => (e) => { post[n] = e.target.value; }, field = (tag, n, p) => { const e = h(tag, { class: 'field', oninput: keep(n), ...p }); e.value = post[n]; return e; };
  const form = me && h('form', { onsubmit: async (e) => {
    e.preventDefault(); const b = $('#announce'); b.disabled = true;
    const r = await hub.announce(post.title, post.body); b.disabled = false;
    if (r.error) return toast(r.error);
    post.title = post.body = ''; toast('Announcement sent.'); if (view === 'news') draw(); pollNews();
  } }, h('label', { class: 'wide' }, 'Title', field('input', 'title', { maxlength: 100, minlength: 3, required: true })), h('label', { class: 'wide' }, 'Message (optional)', field('textarea', 'body', { maxlength: 2000, rows: 4 })),
    h('div', { class: 'wide row' }, h('button', { class: 'main', id: 'announce' }, 'Send to everyone'), h('span', { class: 'dim' }, `Posting as ${me.name}`)));
  return [h('div', { id: 'update' }, updateNote()), h('div', { class: 'head' }, h('div', {}, h('h1', {}, 'Announcements'), h('p', { class: 'dim' }, 'News from the Liberty team.'))), form, h('div', { id: 'news' }),
    me && !S.accounts ? h('button', { class: 'small team', onclick: async () => { await hub.signOut(); signedIn(null); } }, 'Sign out') : !account && !S.accounts && h('button', { class: 'small team', onclick: () => { $('#loginmsg').textContent = ''; $('#login').showModal(); } }, 'Team sign in')];
}
$('#nologin').addEventListener('click', () => $('#login').close());
$('#login').addEventListener('close', () => { $('#password').value = ''; });
$('#login form').addEventListener('submit', async (e) => {
  e.preventDefault(); const b = $('#dologin'); b.disabled = true; $('#loginmsg').textContent = '';
  const r = await hub.signIn($('#email').value, $('#password').value); b.disabled = false; $('#password').value = '';
  if (r.error) { $('#loginmsg').textContent = r.error; return; }
  $('#login').close(); signedIn(r.v, true);
});

// Accounts: optional. They keep configs and favorites when someone changes PC.
let account = null, favTimer = 0, myStyle = '';
const configs = {};
function drawAccount() {
  const b = $('#acct'); b.hidden = !account && !S.sync; b.replaceChildren(account ? (account.name ? nameTag(account.name, myStyle) : 'Choose a name') : 'Sign in');
}
async function signedIn(v, fresh) {
  account = v?.account || null; me = v?.poster || null; myStyle = v?.style || ''; nameDraft = null; resetChat();
  for (const k of Object.keys(configs)) delete configs[k];
  drawAccount();
  if (!account && S.accounts && !skipped) welcome(!!store('had-account'));
  if (view !== 'suggestion' && view !== 'issue') draw(true);
  if (!account) return;
  checkChat();
  if (!account.name) askName(true);
  if (!S.sync) return;   // syncing starts when accounts launch
  // A new sign-in joins both lists. After that the account's list wins, unless this PC has changes that were not sent yet.
  const r = await hub.favorites();
  if (r.error) return;
  const mine = favList(), both = fresh ? [...new Set([...r.v, ...mine])] : store('favs-unsent') ? mine : r.v;
  setFavs(both); drawMine(); if (view === 'games') draw(true);
  if (JSON.stringify([...both].sort()) !== JSON.stringify([...r.v].sort())) sendFavs();
}
// The first thing people see once accounts are on. If the account service can't be reached, they can still get in.
let joining = true, skipped = false;
function welcome(back) {
  joining = !back; const d = $('#welcome');
  $('#wtitle').textContent = joining ? 'Welcome to Liberty Hub' : 'Welcome back';
  $('#wtext').textContent = joining ? 'Choose a display name and password. That is your account.' : 'Sign in with your display name and password.';
  $('#wgo').textContent = joining ? 'Create account' : 'Sign in';
  $('#wswap').textContent = joining ? 'I already have an account' : 'Create a new account';
  $('#wnote').hidden = !joining; $('#wmsg').textContent = ''; $('#wpass').autocomplete = joining ? 'new-password' : 'current-password';
  if (!d.open) { $('#wskip').hidden = true; d.showModal(); $('#wname').focus(); }
}
const closeWelcome = () => { $('#wpass').value = ''; $('#wshow').checked = false; $('#wpass').type = 'password'; $('#welcome').close(); };
$('#welcome').addEventListener('cancel', (e) => e.preventDefault());
$('#welcome').addEventListener('close', () => { if (!account && !skipped && S.accounts) welcome(!joining); });
$('#wswap').addEventListener('click', () => welcome(joining));
$('#wshow').addEventListener('change', (e) => { $('#wpass').type = e.target.checked ? 'text' : 'password'; });
$('#wprivacy').addEventListener('click', () => act('link', 'privacy'));
$('#wskip').addEventListener('click', () => { skipped = true; closeWelcome(); toast('You can sign in later from the bottom left.'); });
$('#welcome form').addEventListener('submit', async (e) => {
  e.preventDefault(); const b = $('#wgo'); b.disabled = $('#wswap').disabled = true; $('#wmsg').textContent = '';
  const r = await hub[joining ? 'createAccount' : 'nameSignIn']($('#wname').value, $('#wpass').value);
  b.disabled = $('#wswap').disabled = false;
  if (r.error) { $('#wmsg').textContent = r.error; if (r.service) $('#wskip').hidden = false; return; }
  skipped = false; store('had-account', true); account = r.v.account; closeWelcome();
  toast(joining ? `Welcome, ${account.name}.` : `Welcome back, ${account.name}.`); signedIn(r.v, true);
});
// Everyone who signs in picks a name first. They can change it later from their account page.
let mustName = false;
function askName(must) {
  mustName = must; const d = $('#named');
  $('#dname').value = account.suggested; $('#namemsg').textContent = ''; $('#noname').textContent = must ? 'Sign out' : 'Cancel';
  if (!d.open) d.showModal();
  $('#dname').select();
}
$('#named').addEventListener('cancel', (e) => { if (mustName) e.preventDefault(); });
$('#named').addEventListener('close', () => { if (mustName && account && !account.name) askName(true); });
$('#noname').addEventListener('click', async () => {
  const out = mustName; mustName = false; $('#named').close();
  if (out) { await hub.signOut(); signedIn(null); }
});
$('#named form').addEventListener('submit', async (e) => {
  e.preventDefault(); const b = $('#doname'); b.disabled = true; $('#namemsg').textContent = '';
  const r = await hub.setName($('#dname').value); b.disabled = false;
  if (r.error) { $('#namemsg').textContent = r.error; return; }
  account = r.v; mustName = false; $('#named').close(); drawAccount(); toast(`You are now ${account.name}.`);
  if (view === 'account') draw(true);
});
async function sendFavs() { const r = await hub.saveFavorites(favList()); store('favs-unsent', !!r.error); }
globalThis.onFavs = () => { if (!account || !S.sync) return; store('favs-unsent', true); clearTimeout(favTimer); favTimer = setTimeout(sendFavs, 800); };
function accountView() {
  if (!account && S.accounts) return [h('div', { class: 'head' }, h('h1', {}, 'Your account')), h('div', { class: 'panel stack copy' }, h('p', {}, 'Sign in to save your menu configs and favorites, and get them back on any PC.'), h('button', { class: 'main', onclick: () => welcome(true) }, 'Sign in or create an account'))];
  if (!account) return [h('div', { class: 'head' }, h('h1', {}, 'Sign in')), h('div', { class: 'panel stack copy' },
    h('p', {}, 'Sign in to save your menu configs and favorites, and get them back on any PC. You can use everything else without an account.'),
    h('div', { class: 'row' }, h('button', { class: 'discord', onclick: async (e) => {
      const b = e.target; b.disabled = true; b.textContent = 'Finish in your browser';
      const r = await hub.discordSignIn(); b.disabled = false; b.textContent = 'Sign in with Discord';
      if (r.error) return toast(r.error);
      if (r.v.account.name) toast(`Signed in as ${r.v.account.name}.`); signedIn(r.v, true);
    } }, 'Sign in with Discord'), h('button', { onclick: () => act('link', 'privacy') }, 'What we keep')),
    h('p', { class: 'dim' }, 'Discord opens in your browser. We never see your Discord password.'))];
  return [h('div', { class: 'head' }, h('div', {}, h('h1', {}, account.name ? nameTag(account.name, myStyle) : 'Your account'), h('p', { class: 'dim' }, S.sync ? 'Your favorites and saved configs follow this account. Save a config from any game\'s page.' : 'You are signed in.'))),
    h('div', { class: 'row' }, !S.accounts && h('button', { onclick: () => askName(!account.name) }, 'Change display name'), h('button', { onclick: () => { part = 'name'; show('custom'); } }, 'Change name color'), h('button', { onclick: async () => { await hub.signOut(); signedIn(null); toast('Signed out.'); } }, 'Sign out'), h('button', { onclick: () => act('link', 'privacy') }, 'What we keep'),
      S.sync && h('button', { onclick: async () => { if (!await ask('Delete your Liberty Hub account? Your saved configs, synced favorites and chat messages are erased and can\'t be brought back.')) return; const r = await hub.deleteAccount(); if (r.error) return toast(r.error); signedIn(null); toast('Your account was deleted.'); } }, 'Delete account'))];
}
function configsBox(g) {
  if (!g.settingsFolder || !S.sync) return null;
  const head = h('h2', {}, 'Your configs');
  if (!account) return h('div', {}, head, h('p', { class: 'dim' }, 'Sign in to save this menu\'s switches, sliders and keybinds.'), h('button', { class: 'small', style: 'margin-top:8px', onclick: () => show('account') }, 'Sign in'));
  const list = h('div'), name = h('input', { class: 'field', maxlength: 40, placeholder: 'Config name', 'aria-label': 'Config name' });
  const fill = () => { const c = configs[g.id]; list.replaceChildren(...(!c ? [h('p', { class: 'dim' }, 'Loading')] : c.error ? [h('p', { class: 'dim' }, c.error)] : c.length ? c.map((x) => h('div', { class: 'cfg' }, h('span', {}, x.name, h('small', {}, `Saved ${ago(x.updated_at)}`)),
    h('button', { class: 'small', onclick: async () => { if (!await ask(`Load "${x.name}"? It replaces the menu's current settings.`)) return; const r = await hub.loadConfig(g.id, x.id); toast(r.error || `"${x.name}" is loaded. Open the menu to use it.`); } }, 'Load'),
    h('button', { class: 'small', onclick: async () => { if (!await ask(`Delete "${x.name}"?`)) return; const r = await hub.deleteConfig(x.id); if (r.error) return toast(r.error); get(); } }, 'Delete'))) : [h('p', { class: 'dim' }, 'Nothing saved yet.')])); };
  const get = async () => { const r = await hub.configs(g.id); configs[g.id] = r.error ? { error: r.error } : r.v; fill(); };
  const save = h('form', { class: 'plain', onsubmit: async (e) => {
    e.preventDefault(); const n = name.value.trim(), old = Array.isArray(configs[g.id]) && configs[g.id].some((x) => x.name === n);
    if (old && !await ask(`Replace "${n}" with the menu's current settings?`)) return;
    const r = await hub.saveConfig(g.id, n); if (r.error) return toast(r.error);
    name.value = ''; toast(`"${n}" is saved.`); get();
  } }, h('div', { class: 'save' }, name, h('button', { class: 'small' }, 'Save current settings')));
  fill(); if (!configs[g.id] || configs[g.id].error) get();
  return h('div', {}, head, h('p', { class: 'dim' }, `Saves the switches, sliders and keybinds in ${g.menuName}. It does not save your game.`), save, list);
}

const guideView = () => [h('div', { class: 'head' }, h('h1', {}, 'Setup Guide')), h('ol', { class: 'steps copy' }, [
  ['Install the game', 'Liberty Hub works with games you own on Steam. Install the game there first.'],
  ['Let the hub find it', 'Your game appears under My Games on the right. If it does not, press Rescan.'],
  ['Activate the menu', 'Open the game here and press Activate Menu. We check every download against the file we published.'],
  ['Follow the steps for your game', 'Each game\'s page here shows how to use its menu. Some start the game for you, and others open once you are playing.'],
  ['Keep it updated', 'After a game update, a menu can stop working until we update it. An Update button shows here when a new version is out.']
].map(([t, p]) => h('li', {}, h('h3', {}, t), h('p', { class: 'dim' }, p)))),
h('div', { class: 'stack copy' }, h('h2', {}, 'Before you start'), h('ul', {}, ['Back up your save files. Mods can break a save.', 'Use menus solo, offline, or with friends who agree to it. Modding online can get your account banned depending on game.', 'If your antivirus flags a menu, leave it blocked and tell us in Report an Issue.'].map((t) => h('li', {}, t))), h('p', { class: 'dim' }, `Liberty Hub version ${S.version || ''}. We are not connected to the makers of these games.`))];

function draw(keep) {
  const top = main.scrollTop, g = open && S.games.find((x) => x.id === open);
  document.querySelectorAll('nav [data-v]').forEach((b) => b.dataset.v === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  main.replaceChildren(...(view === 'games' ? (g ? gameView(g) : gamesView()) : view === 'guide' ? guideView() : view === 'news' ? newsView() : view === 'chat' ? chatView() : view === 'custom' ? customView() : view === 'account' ? accountView() : communityView(view)).filter(Boolean));
  main.classList.toggle('chatting', view === 'chat');
  if (keep) main.scrollTop = top;
  if (view === 'chat' && account) { drawLog(true); pollChat(); }
  if (KIND[view]) { drawList(view); poll(view); }
  if (view === 'news') { drawNews(); pollNews(); }
}
document.querySelectorAll('nav [data-v]').forEach((b) => b.addEventListener('click', () => show(b.dataset.v)));
$('#discord').addEventListener('click', () => act('link', 'discord'));
$('#rescan').addEventListener('click', async (e) => { const b = e.target; b.disabled = true; await sync(true); b.disabled = false; toast('Game list is up to date.'); });
q.addEventListener('input', () => { view = 'games'; open = ''; draw(); });
hub.onProgress((id, p) => { const g = S.games.find((x) => x.id === id); if (!g) return; g.progress = p; if (open === id) { const b = $('.bar i'); if (b) { b.style.width = p + '%'; $('#pct').textContent = p + '%'; } } });
setInterval(() => { if (view === 'news' && !document.hidden) pollNews(); }, 5000);
setInterval(() => { if (view !== 'news' && !document.hidden) checkNews(); }, 30000);
setInterval(() => { if (KIND[view] && !document.hidden) poll(view); }, 5000);
setInterval(() => { if (!document.hidden) sync(true); }, 600000);
// The glow rests while another window, such as a game, is in front.
addEventListener('blur', () => document.body.classList.add('away'));
addEventListener('focus', () => document.body.classList.remove('away'));
// Starts once every script is in, so signing in never runs before the chat and Customize code is there.
addEventListener('DOMContentLoaded', () => {
  draw();
  sync(true).then(async () => { checkNews(); const r = await hub.me(); if (r.v) signedIn(r.v); else if (r.error) skipped = true; });
});
