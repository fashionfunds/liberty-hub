// Customize. The look is kept on this PC only. The name color is saved to the account, because everyone sees it.
let part = 'theme', nameDraft = null;
const DIRECTIONS = [[90, 'Left to right'], [135, 'Corner to corner'], [180, 'Top to bottom'], [45, 'Rising corner'], [0, 'Bottom to top']];

// Ready-made solid colors and gradients, plus a mixer for your own.
function fillPicker(label, value, changed, { solidOnly = false, start = '#63b9f0' } = {}) {
  let v = value, tab = v && Theme.stops(v).length > 1 ? 'g' : 's';
  const root = h('div'), set = (x, from) => { v = x; changed(v); if (from) mark(); else paint(); };
  const same = (x) => !!v && Theme.stops(v).join() === Theme.stops(x).join();
  const mark = () => root.querySelectorAll('.sw').forEach((b) => b.setAttribute('aria-pressed', String(same(b.dataset.f))));
  const code = (c, deg) => c.join(',') + (c.length > 1 ? '@' + deg : '');
  function paint() {
    const list = tab === 'g' ? Theme.GRADIENTS : Theme.SOLIDS, base = v || start;
    let c = Theme.stops(base); const deg = h('select', { class: 'field', 'aria-label': 'Direction', onchange: () => mix() }, DIRECTIONS.map(([d, t]) => h('option', { value: d }, t)));
    deg.value = Theme.angle(base);
    if (tab === 's') c = c.slice(0, 1); else if (c.length < 2) c = [c[0], Theme.mix(c[0], '#ffffff', 0.6)];
    const ins = c.map((x, i) => { const e = h('input', { type: 'color', 'aria-label': `${label}, color ${i + 1}`, oninput: () => mix() }); e.value = x; return e; });
    const mix = () => set(code(ins.map((e) => e.value.toLowerCase()), deg.value), true);
    const tabs = !solidOnly && h('div', { class: 'tabs' }, [['s', 'Solid'], ['g', 'Gradient']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(tab === k), onclick: () => { tab = k; paint(); } }, t)));
    root.replaceChildren(h('div', { class: 'picktop' }, tabs || h('span'), h('button', { type: 'button', class: 'small', onclick: () => set(null) }, 'Use normal')),
      h('div', { class: 'sws' }, list.map((f) => h('button', { type: 'button', class: 'sw' + (tab === 'g' ? ' wide' : ''), 'data-f': f, title: Theme.stops(f).join(' to '), 'aria-label': `${label}: ${Theme.stops(f).join(' to ')}`, style: `background:${Theme.css(Theme.stops(f), Theme.angle(f))}`, onclick: () => set(tab === 'g' ? code(Theme.stops(f), v && Theme.stops(v).length > 1 ? Theme.angle(v) : Theme.angle(f)) : f) }))),
      h('div', { class: 'mixer' }, h('span', {}, 'Your own'), ins, tab === 'g' && deg,
        tab === 'g' && (c.length < 3 ? h('button', { type: 'button', class: 'small', onclick: () => set(code([...c, Theme.mix(c[1], '#000000', 0.35)], deg.value)) }, 'Add a third color') : h('button', { type: 'button', class: 'small', onclick: () => set(code(c.slice(0, 2), deg.value)) }, 'Use two colors'))));
    mark();
  }
  paint(); return root;
}
const box = (title, note, ...kids) => h('section', { class: 'box' }, h('h2', {}, title, note && h('small', {}, note)), ...kids);
const opt = (text, control) => h('label', { class: 'opt' }, h('span', {}, text), control);
const tickOpt = (text, key) => { const e = h('input', { type: 'checkbox', onchange: () => Look.set({ [key]: e.checked }) }); e.checked = Look.get()[key]; return opt(text, e); };
const range = (text, key, min, max) => { const e = h('input', { type: 'range', min, max, oninput: () => Look.set({ [key]: Number(e.value) }) }); e.value = Look.get()[key]; return opt(text, e); };
const choice = (text, key, list) => { const e = h('select', { class: 'field', onchange: () => Look.set({ [key]: e.value }) }, list.map(([v, t]) => h('option', { value: v }, t))); e.value = Look.get()[key]; return opt(text, e); };
const fillOpt = (key, label, o) => fillPicker(label, Look.get()[key], (v) => { Look.set({ [key]: v }); afterLook(); }, o);
function afterLook() { drawAccount(); document.querySelectorAll('.preset').forEach((b) => b.setAttribute('aria-pressed', String(isPreset(b.dataset.n)))); }
const isPreset = (n) => { const p = Theme.PRESETS.find((x) => x[0] === n), l = Look.get(); return l.bg === p[1] && l.accent === p[2]; };

const PARTS = {
  theme: () => [
    box('Themes', null, h('div', { class: 'presets' }, Theme.PRESETS.map(([n, bg, ac]) => {
      const b = bg || '#3a3e44', a = ac || '#63b9f0', ink = Theme.contrast('#ffffff', Theme.stops(b)[0]) > 4 ? '#ffffff' : '#17222b';
      return h('button', { class: 'preset', 'data-n': n, 'aria-pressed': String(isPreset(n)), onclick: () => { Look.set({ bg, accent: ac }); draw(true); drawAccount(); } },
        h('div', { class: 'pic', style: `background:${Theme.css(Theme.stops(b), Theme.angle(b))}` }, h('i', { style: `background:${ink}` }), h('i', { style: `background:${Theme.css(Theme.stops(a), Theme.angle(a))}` })), h('span', {}, n));
    }))),
    box('Background', 'Text switches between light and dark to match', fillOpt('bg', 'Background', { start: '#3a3e44' })),
    box('Buttons and highlights', null, fillOpt('accent', 'Buttons'))],
  name: () => {
    if (!account) return [h('div', { class: 'panel stack copy' }, h('p', {}, 'Your name color is part of your account, so sign in first.'), h('button', { class: 'main', onclick: () => (S.accounts ? welcome(true) : show('account')) }, 'Sign in'))];
    if (nameDraft === null) nameDraft = myStyle || '';
    const n = account.name || 'Your name', peek = h('div', { class: 'peek' }), save = h('button', { class: 'main' }, 'Save name color'), glow = h('input', { type: 'checkbox' });
    const col = () => nameDraft.replace('+glow', ''); glow.checked = nameDraft.endsWith('+glow');
    const on = (bg, ink, t) => { const e = h('span', { class: 'who' }, n); const s = Theme.nameCss(nameDraft, bg); if (s) e.setAttribute('style', s); return h('div', { style: `background:${bg};color:${ink}` }, e, h('p', {}, 'This is how your name looks.'), h('small', {}, t)); };
    const show_ = () => { peek.replaceChildren(on(Look.surface(), Theme.contrast('#ffffff', Look.surface()) > 4 ? '#ffffff' : '#17222b', 'On your theme'), on('#24272b', '#ffffff', 'For someone on a dark theme'), on('#f4f7f9', '#17222b', 'For someone on a light theme')); save.disabled = nameDraft === (myStyle || ''); };
    const set = (c) => { nameDraft = c ? c + (glow.checked ? '+glow' : '') : ''; glow.disabled = !c; show_(); };
    glow.addEventListener('change', () => set(col())); glow.disabled = !col();
    save.addEventListener('click', async () => {
      save.disabled = true; const want = nameDraft, r = await hub.saveStyle(want);
      if (r.error) { save.disabled = false; return toast(r.error); }
      myStyle = want; drawAccount(); show_(); toast('Your name color is saved. Everyone sees it now.');
    });
    show_();
    return [box('Your name color', 'Everyone sees this', h('p', { class: 'dim' }, 'It shows in the chat, and on suggestions, reports and announcements you post with your name. Very dark or very light colors shift a little on some themes so your name can always be read.'), peek, fillPicker('Name', col() || null, set), h('div', { class: 'row', style: 'margin-top:14px' }, h('label', { class: 'tick' }, glow, 'Add a soft glow'), save))];
  },
  mark: () => [
    box('Statue watermark', 'The statue behind the app', tickOpt('Show the statue', 'markOn'), range('How strong it is', 'strength', 2, 60), range('Size', 'height', 200, 620), choice('Where it stands', 'place', [['right', 'Right'], ['center', 'Middle'], ['left', 'Left']])),
    box('Statue color', null, fillOpt('mark', 'Statue', { start: '#ffffff' }), tickOpt('Color the logo at the top too', 'logo')),
    box('Torch flame', null, fillOpt('flame', 'Flame', { start: '#ff3b24' })),
    box('"Made by Liberty" text', null, fillOpt('made', 'Made by Liberty text', { start: '#c5ccd2' }))],
  more: () => [
    box('Size and shape', null, choice('Text size', 'size', [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']]), choice('Corners', 'corners', [['sharp', 'Square'], ['normal', 'Rounded'], ['round', 'Extra round']]), tickOpt('Show My Games on the right', 'mine'))],
  fx: () => {
    const storm = (c) => { afterLook(); Storm.plan(); Storm.show(); return c; }, pickS = (text, key, list) => { const e = choice(text, key, list); e.addEventListener('change', storm); return e; }, slide = (text, key, lo, hi) => { const e = range(text, key, lo, hi); e.addEventListener('input', Storm.plan); e.addEventListener('change', storm); return e; };
    const on = tickOpt('Show lightning and slashes', 'storm'); on.addEventListener('change', storm);
    return [
    h('section', { class: 'box' }, h('div', { class: 'boxtop' }, h('h2', {}, 'Lightning and slashes'), h('button', { class: 'small', onclick: () => (Look.get().storm ? Storm.show() : toast('Turn it on first.')) }, 'Show me one')), h('p', { class: 'dim' }, 'Soft flashes of light from different spots behind the app. They rest while you play.'),
      on, pickS('Style', 'stormStyle', [['both', 'Lightning and slashes'], ['slash', 'Slashes only'], ['bolt', 'Lightning only']]), slide('How bright', 'stormPower', 5, 100), slide('Blur', 'stormBlur', 0, 14),
      pickS('How often', 'stormRate', [['rare', 'Now and then'], ['normal', 'Normal'], ['often', 'Often']]), pickS('Size', 'stormSize', [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']]), pickS('Speed', 'stormSpeed', [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']])),
    box('Lightning color', 'Follows your theme until you pick one', fillPicker('Lightning', Look.get().bolt, (v) => { Look.set({ bolt: v }); Storm.show(); }, { start: '#b1dcf8' })),
    box('Moving glow', 'The soft light behind everything', tickOpt('Show the moving glow', 'glow'), fillOpt('blob', 'Moving glow', { solidOnly: true, start: '#ffffff' })),
    box('Glow when you point at something', null, fillOpt('hover', 'Hover glow', { solidOnly: true, start: '#ffffff' }))];
  }
};
function customView() {
  return [h('div', { class: 'head' }, h('div', {}, h('h1', {}, 'Customize'), h('p', { class: 'dim' }, part === 'name' ? 'Choose how your name looks to everyone.' : 'Only you see these changes. They stay on this PC.')),
    h('button', { class: 'small', onclick: async () => { if (!await ask('Go back to the normal Liberty look? Your name color stays as it is.')) return; Look.set(Look.normal()); Storm.plan(); drawAccount(); draw(); toast('Back to the normal look.'); } }, 'Reset look')),
  h('div', { class: 'tabs', style: 'width:fit-content;margin-bottom:14px;flex-wrap:wrap' }, [['theme', 'Theme'], ['name', 'Name color'], ['mark', 'Watermark'], ['fx', 'Effects'], ['more', 'More']].map(([k, t]) => h('button', { 'aria-pressed': String(part === k), onclick: () => { part = k; draw(); main.scrollTop = 0; } }, t))),
  ...PARTS[part]()];
}
