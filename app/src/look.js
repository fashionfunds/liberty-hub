// This PC's look. Loaded before the page is drawn, so the normal colors never flash first.
(function () {
  const KEY = 'look', T = globalThis.Theme, pick = (v, list, d) => (list.includes(v) ? v : d);
  const num = (v, lo, hi, d) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d), fill = (v) => (T.validFill(v) ? v : null);
  // Anything unexpected in the saved look falls back to the normal one.
  const clean = (r) => ({
    bg: fill(r?.bg), accent: fill(r?.accent), hover: fill(r?.hover), blob: fill(r?.blob), glow: r?.glow !== false,
    mark: fill(r?.mark), flame: fill(r?.flame), made: fill(r?.made), markOn: r?.markOn !== false, logo: r?.logo === true,
    strength: num(r?.strength, 2, 60, 8), height: num(r?.height, 200, 620, 400), place: pick(r?.place, ['left', 'center', 'right'], 'right'),
    size: pick(r?.size, ['small', 'normal', 'large'], 'normal'), corners: pick(r?.corners, ['sharp', 'normal', 'round'], 'normal'), mine: r?.mine !== false,
    storm: r?.storm !== false, bolt: fill(r?.bolt), stormStyle: pick(r?.stormStyle, ['both', 'slash', 'bolt'], 'both'), stormPower: num(r?.stormPower, 5, 100, 50), stormBlur: num(r?.stormBlur, 0, 14, 3),
    stormRate: pick(r?.stormRate, ['rare', 'normal', 'often'], 'normal'), stormSize: pick(r?.stormSize, ['small', 'normal', 'large'], 'normal'), stormSpeed: pick(r?.stormSpeed, ['slow', 'normal', 'fast'], 'normal')
  });
  let look; try { look = clean(JSON.parse(localStorage.getItem(KEY))); } catch { look = clean(null); }
  let now = T.themeVars(look), used = [], bar = '';

  const ENDS = { 0: [0, 500, 0, 80], 45: [90, 480, 350, 100], 90: [85, 0, 350, 0], 135: [90, 90, 350, 490], 180: [0, 80, 0, 500] };
  function paint(box, body, flame) {
    const svg = box.querySelector('svg'); if (!svg) return;
    const path = svg.querySelector('.body'), grad = svg.querySelector('[id$="-body"]'), c = body ? T.stops(body) : ['#ffffff'];
    const stop = (at, color, o) => { const e = document.createElementNS('http://www.w3.org/2000/svg', 'stop'); e.setAttribute('offset', at); e.setAttribute('stop-color', color); if (o != null) e.setAttribute('stop-opacity', o); return e; };
    ['x1', 'y1', 'x2', 'y2'].forEach((k, i) => grad.setAttribute(k, ENDS[body ? T.angle(body) : 90][i]));
    grad.replaceChildren(...c.map((x, i) => stop(c.length > 1 ? i / (c.length - 1) : 0, x)));
    path.setAttribute('fill', c.length > 1 ? `url(#${grad.id})` : c[0]);
    if (!flame && !box.dataset.flame) return;   // the drawing already has the normal red flame
    box.dataset.flame = '1';
    const f = flame ? T.stops(flame) : ['#ff8a3c', '#ff3b24', '#d90f1e'], mid = f[Math.floor((f.length - 1) / 2)], inner = svg.querySelectorAll('.flame path')[1];
    svg.querySelector('[id$="-fl"]').replaceChildren(...f.map((x, i) => stop(f.length > 1 ? i / (f.length - 1) : 0, x)));
    inner.setAttribute('fill', flame ? T.mix(f[0], '#ffffff', 0.65) : '#ffd9a8');
    svg.querySelector('[id$="-gl"]').replaceChildren(stop(0, T.mix(mid, '#ffffff', 0.4), 0.95), stop(0.2, mid, 0.7), stop(0.5, mid, 0.24), stop(1, mid, 0));
  }
  function apply() {
    now = T.themeVars(look);
    const st = document.documentElement.style;
    for (const k of used) st.removeProperty(k);
    used = Object.keys(now.vars).map((k) => '--' + k);
    for (const [k, v] of Object.entries(now.vars)) st.setProperty('--' + k, v);
    const ink = now.vars.text || '#ffffff', next = now.bar + ink;
    if (next !== bar) { bar = next; globalThis.hub?.titleBar(now.bar, ink); }
    if (!document.body) return;
    const m = document.querySelector('.mark'), c = document.body.classList;
    c.toggle('nomine', !look.mine); c.toggle('noglow', !look.glow);
    m.hidden = !look.markOn; m.className = 'mark ' + look.place; m.style.height = look.height + 'px'; m.style.opacity = look.strength / 100;
    paint(m, look.mark || (now.vars.text && now.vars.text !== '#ffffff' ? '#17222b' : null), look.flame);
    document.querySelectorAll('.logo').forEach((e) => paint(e, look.logo ? look.mark : null, look.flame));
  }
  let timer = 0;
  globalThis.Look = {
    get: () => look, normal: () => clean(null),
    set(change) { look = clean({ ...look, ...change }); apply(); clearTimeout(timer); timer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(look)); } catch {} }, 150); },
    surface: () => now.surface,
    // The lightning's colors. Without a choice it follows the theme, lighter on dark ones so it reads as light.
    storm() { if (look.bolt) return T.stops(look.bolt); const a = T.stops(look.accent || '#63b9f0'); return now.text === '#ffffff' ? a.map((c) => T.mix(c, '#ffffff', 0.5)) : a; },
    start() {
      document.querySelector('.mark').innerHTML = DRAWINGS.mark;
      document.querySelectorAll('.logo').forEach((e, i) => { e.innerHTML = i ? DRAWINGS.logo2 : DRAWINGS.logo; });
      apply();
    }
  };
  // A name in its owner's colors, kept readable on this PC's background.
  globalThis.nameTag = (name, style, cls = '') => { const e = document.createElement('span'); e.className = 'who ' + cls; e.textContent = name; const s = T.nameCss(style, now.surface); if (s) e.setAttribute('style', s); return e; };
  apply();
})();
