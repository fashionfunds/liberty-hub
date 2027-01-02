// Open Chat. Everyone with an account can read and write. The database decides who may remove what.
const talk = { rev: 0, role: '', list: new Map(), state: 'loading', busy: false, again: false, draft: '', gen: 0 };
const EMOJI = {
  'Recent': ['🕘', ''],
  'Smileys': ['😀', '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 🤥 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🤧 🥵 🥶 🥴 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 💩 🤡 👹 👺 👻 👽 👾 🤖 😺 😸 😹 😻 😼 😽 🙀 😿 😾'],
  'Hands and people': ['👍', '👍 👎 👌 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 🖖 👋 👊 ✊ 🤛 🤜 👏 🙌 👐 🤲 🤝 🙏 💪 🦾 👀 👁️ 🧠 👅 👄 🗣️ 👤 👥 🙋 🤦 🤷 🙇 🏃 💃 🕺 🧍 🧙 🧛 🧟 🦸 🦹 🥷 👑 🎩 🕶️ 🎓'],
  'Games and fun': ['🎮', '🎮 🕹️ 👾 🎲 ♟️ 🃏 🎯 🏆 🥇 🥈 🥉 🏅 🎖️ ⚔️ 🗡️ 🛡️ 🏹 🔫 💣 🧨 🔮 🗝️ 🔒 🔓 💎 💰 💵 🚗 🏎️ 🚓 🏍️ 🚁 🚀 🛸 🗽 🏙️ 🎵 🎶 🎧 🎤 🎸 🥁 🎬 📷 💻 🖥️ ⌨️ 🖱️ 📱 🔋 🛠️ 🔧 ⚙️ 🎉 🎊 🎈 🎁 ⚽ 🏀 🏈 ⚾ 🎾 🎱 🥊'],
  'Animals and nature': ['🐺', '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐔 🐧 🐦 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🦋 🐌 🐞 🐢 🐍 🦎 🐙 🦑 🦀 🐠 🐬 🐳 🦈 🐊 🐉 🌵 🌲 🌴 🍀 🍁 🌹 🌻 🌞 🌝 🌚 🌙 ⭐ 🌟 ✨ ⚡ 🔥 🌈 ☁️ ❄️ ☃️ 🌊 💧'],
  'Food': ['🍕', '🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🍒 🍑 🥭 🍍 🥝 🍅 🥑 🌶️ 🌽 🥕 🍞 🥐 🧀 🥚 🍳 🥓 🥩 🍗 🍖 🌭 🍔 🍟 🍕 🥪 🌮 🌯 🍝 🍜 🍣 🍤 🍙 🍚 🍦 🍩 🍪 🎂 🍰 🧁 🍫 🍬 🍭 🍿 ☕ 🍵 🥤 🧃 🧊'],
  'Hearts and signs': ['❤️', '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 💕 💞 💓 💗 💖 💘 💝 💯 💢 💥 💫 💦 💨 💬 💭 💤 ✅ ❌ ❓ ❗ ‼️ ⁉️ ⚠️ 🚫 ⛔ 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ 🔺 🔻 ➡️ ⬅️ ⬆️ ⬇️ 🔄 🆗 🆒 🆕 🆓 🔔 🔕 📌 📣 ⏰ ⏳']
};
const emojiOnly = (t) => t.length < 40 && /^(?:(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0f)\s*){1,12}$/u.test(t) && [...new Intl.Segmenter('en').segment(t.replace(/\s/g, ''))].length <= 3;
const clock = (t) => { const d = new Date(t), at = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? at : `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${at}`; };

function resetChat() { talk.gen++; talk.rev = 0; talk.role = ''; talk.list.clear(); talk.state = 'loading'; talk.busy = false; $('#chatdot').hidden = true; }
const chatSeen = (id) => { if (id > (store('chat-seen') || 0)) store('chat-seen', id); $('#chatdot').hidden = true; };
// One small window that offers a few choices and gives back the one that was pressed.
function pickOne(title, text, ways) {
  const d = $('#pick'); d.querySelector('h2').textContent = title; d.querySelector('p').textContent = text; d.returnValue = '';
  d.querySelector('.ways').replaceChildren(...ways.map(([v, t]) => h('button', { onclick: () => d.close(v) }, t)), h('button', { onclick: () => d.close('') }, 'Cancel'));
  d.showModal();
  return new Promise((r) => d.addEventListener('close', () => r(d.returnValue), { once: true }));
}
async function onMessage(m) {
  if (talk.role !== 'owner' || m.mine) {
    if (!await ask(m.mine ? 'Remove your message for everyone?' : `Remove this message from ${m.name} for everyone?`)) return;
    return done(await hub.chatRemove(m.id), 'Message removed.');
  }
  const mod = m.role === 'mod', blocked = m.role === 'blocked';
  const way = await pickOne(m.name, 'What do you want to do?', [['msg', 'Remove this message'], blocked ? ['unblock', 'Let them back into the chat'] : ['wipe', 'Remove them from the chat, with all their messages'], !blocked && ['block', 'Remove them from the chat, keep their messages'],
    !blocked && [mod ? 'unmod' : 'mod', mod ? 'Stop them being a moderator' : 'Make them a moderator']].filter(Boolean));
  if (way === 'msg') done(await hub.chatRemove(m.id), 'Message removed.');
  if (way === 'wipe' || way === 'block') done(await hub.chatBlock(m.name, true, way === 'wipe'), `${m.name} was removed from the chat.`);
  if (way === 'unblock') done(await hub.chatBlock(m.name, false, false), `${m.name} can use the chat again.`);
  if (way === 'mod' || way === 'unmod') done(await hub.chatMod(m.name, way === 'mod'), way === 'mod' ? `${m.name} can now remove messages.` : `${m.name} is no longer a moderator.`);
}
async function done(r, t) { toast(r.error || t); await pollChat(); }
async function peopleBox() {
  const d = $('#people');
  const fill = async () => {
    const r = await hub.chatPeople();
    if (r.error) { toast(r.error); return false; }
    const rows = (list, none, label, undo) => h('div', { class: 'people' }, list.length ? list.map((n) => h('div', {}, h('span', {}, n), h('button', { class: 'small', onclick: async () => { const x = await undo(n); if (x.error) toast(x.error); fill(); } }, label))) : h('p', { class: 'dim' }, none));
    const name = h('input', { class: 'field', maxlength: 20, placeholder: 'Their account name', 'aria-label': 'Account name' });
    const add = h('form', { onsubmit: async (e) => { e.preventDefault(); const n = name.value.trim(); if (!n) return; const x = await hub.chatMod(n, true); toast(x.error || `${n} can now remove messages.`); if (!x.error) fill(); } }, name, h('button', { class: 'main' }, 'Add'));
    d.replaceChildren(h('h2', {}, 'Chat people'), h('h3', {}, 'Moderators'), h('p', { class: 'dim' }, 'They can remove anyone\'s messages except yours. Only you can remove people.'), rows(r.v.mods, 'Nobody yet.', 'Remove as moderator', (n) => hub.chatMod(n, false)), add,
      h('h3', {}, 'Removed from the chat'), rows(r.v.blocked, 'Nobody.', 'Let back in', (n) => hub.chatBlock(n, false, false)), h('div', { class: 'row' }, h('button', { onclick: () => d.close() }, 'Close')));
    return true;
  };
  if (await fill()) d.showModal();
}
function drawLog(jump) {
  const box = $('#log'); if (!box) return;
  const say = $('.say'), off = talk.state !== 'on', low = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  for (const e of say.elements) e.disabled = off;
  const people = $('#manage'); if (people) people.hidden = talk.role !== 'owner';
  const note = { loading: 'Loading', off: 'The chat is not switched on yet.', blocked: 'You were removed from the chat. If you think this is a mistake, tell us in Report an Issue.', error: 'The chat could not be loaded. It will try again by itself.' }[talk.state];
  if (note) return box.replaceChildren(h('div', { class: 'empty' }, note));
  const all = [...talk.list.values()]; let last = null;
  box.replaceChildren(...(all.length ? all.map((m) => {
    const first = !last || last.name !== m.name || new Date(m.at) - new Date(last.at) > 300000; last = m;
    const may = m.mine || talk.role === 'owner' || (talk.role === 'mod' && m.role !== 'owner');
    return h('div', { class: 'msg' + (first ? ' first' : '') + (m.mine ? ' me' : '') }, first && h('div', { class: 'by' }, nameTag(m.name, m.style), (m.role === 'owner' || m.role === 'mod') && h('span', { class: 'role ' + m.role }, m.role === 'owner' ? 'Owner' : 'Mod'), h('time', {}, clock(m.at))),
      h('div', { class: 'says' }, h('p', { class: emojiOnly(m.body) ? 'big' : 'bub', title: clock(m.at) }, m.body), may && h('button', { class: 'small do', 'aria-label': `Options for message from ${m.name}`, onclick: () => onMessage(m) }, talk.role === 'owner' && !m.mine ? 'Options' : 'Remove')));
  }) : [h('div', { class: 'empty' }, 'No messages yet. Say hello.')]));
  if (jump || low) { box.scrollTop = box.scrollHeight; $('#newer').hidden = true; } else if (talk.fresh) $('#newer').hidden = false;
  talk.fresh = false;
}
async function pollChat() {
  if (!account) return;
  if (talk.busy) { talk.again = true; return; }
  const gen = talk.gen, first = talk.rev === 0; talk.busy = true;
  const r = await hub.chatRead(talk.rev);
  if (gen !== talk.gen) return;   // someone signed out or in while this was loading
  talk.busy = false;
  const was = talk.state + talk.role;
  if (r.error) { if (talk.state === 'loading') talk.state = 'error'; }
  else if (!r.v.connected) talk.state = 'off';
  else {
    talk.role = r.v.role; talk.state = r.v.role === 'blocked' ? 'blocked' : 'on';
    if (talk.state === 'blocked') { talk.list.clear(); talk.rev = 0; }
    else {
      if (first) talk.list.clear();
      for (const m of r.v.messages) { if (m.removed) talk.list.delete(m.id); else { if (!talk.list.has(m.id) && !m.mine) talk.fresh = true; if (talk.list.has(m.id) || !talk.list.size || m.id > Math.min(...talk.list.keys())) talk.list.set(m.id, m); } }
      while (talk.list.size > 300) talk.list.delete(talk.list.keys().next().value);
      talk.rev = r.v.rev;
      if (view === 'chat') chatSeen(Math.max(0, ...talk.list.keys()));
    }
  }
  if (view === 'chat' && (was !== talk.state + talk.role || r.v?.messages?.length || (first && talk.state !== 'error'))) drawLog(first);
  if (talk.again) { talk.again = false; pollChat(); }
}
async function checkChat() {
  if (!account || view === 'chat') return;
  const r = await hub.chatTop();
  if (!r.error && view !== 'chat') $('#chatdot').hidden = !(r.v > (store('chat-seen') || 0));
}
function emojiBox(put) {
  const box = h('div', { id: 'emoji', hidden: true }), all = h('div', { class: 'all' }), recent = () => store('emoji') || [];
  let group = recent().length ? 'Recent' : 'Smileys';
  const fill = () => {
    tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.g === group)));
    const list = group === 'Recent' ? recent() : EMOJI[group][1].split(' ');
    all.replaceChildren(...(list.length ? list.map((e) => h('button', { type: 'button', onclick: () => { store('emoji', [e, ...recent().filter((x) => x !== e)].slice(0, 32)); put(e); } }, e)) : [h('p', { class: 'dim', style: 'grid-column:1/-1;padding:8px' }, 'Emojis you use show up here.')]));
    all.scrollTop = 0;
  };
  const tabs = h('div', { class: 'tabs' }, Object.entries(EMOJI).map(([g, [icon]]) => h('button', { type: 'button', title: g, 'aria-label': g, 'data-g': g, onclick: () => { group = g; fill(); } }, icon)));
  box.append(tabs, all);
  box.open = (on) => { box.hidden = !on; if (on) fill(); };
  return box;
}
function chatView() {
  const head = h('div', { class: 'head' }, h('div', {}, h('h1', {}, 'Open Chat'), h('p', { class: 'dim' }, 'Everyone with a Liberty Hub account can read this. Never share passwords or private details.')), h('button', { id: 'manage', class: 'small', hidden: talk.role !== 'owner', onclick: peopleBox }, 'Manage people'));
  if (!account) return [head, h('div', { class: 'panel stack copy' }, h('p', {}, 'Sign in with your hub account to use the chat.'), h('button', { class: 'main', onclick: () => (S.accounts ? welcome(true) : show('account')) }, 'Sign in'))];
  const box = h('input', { class: 'field', maxlength: 500, placeholder: 'Write a message', 'aria-label': 'Message', autocomplete: 'off', oninput: () => { talk.draft = box.value; count(); } }), left = h('span', { id: 'count' });
  const count = () => { left.textContent = box.value.length > 420 ? `${500 - box.value.length} left` : ''; };
  box.value = talk.draft; count();
  const put = (e) => { if (box.value.length + e.length > 500) return; box.setRangeText(e, box.selectionStart, box.selectionEnd, 'end'); talk.draft = box.value; count(); box.focus(); };
  const emoji = emojiBox(put), smile = h('button', { type: 'button', class: 'smile', 'aria-label': 'Emojis', title: 'Emojis', onclick: () => emoji.open(emoji.hidden) }, '😀');
  let sending = false;
  const form = h('form', { class: 'say', onkeydown: (e) => { if (e.key === 'Escape') { emoji.open(false); box.focus(); } }, onsubmit: async (e) => {
    e.preventDefault(); const t = box.value.trim(); if (!t || sending) return;
    sending = true; const r = await hub.chatSend(t); sending = false;
    if (r.error) return toast(r.error);
    if (box.value.trim() === t) { box.value = talk.draft = ''; count(); }
    emoji.open(false); await pollChat(); const l = $('#log'); if (l) l.scrollTop = l.scrollHeight;
  } }, emoji, smile, box, left, h('button', { class: 'main' }, 'Send'));
  const newer = h('button', { id: 'newer', class: 'small main', hidden: true, onclick: () => { const l = $('#log'); l.scrollTop = l.scrollHeight; newer.hidden = true; } }, 'New messages');
  return [head, h('div', { id: 'log', role: 'log', 'aria-label': 'Messages', tabindex: 0, onscroll: (e) => { const l = e.target; if (l.scrollHeight - l.scrollTop - l.clientHeight < 60) newer.hidden = true; } }), newer, form];
}
document.addEventListener('pointerdown', (e) => { const b = $('#emoji'); if (b && !b.hidden && !e.target.closest('.say')) b.open(false); });
setInterval(() => { if (view === 'chat' && !document.hidden) pollChat(); }, 3000);
setInterval(() => { if (!document.hidden) checkChat(); }, 30000);
