// Colors for the app. A "fill" is one to three colors and a direction: "#63b9f0" or "#3a1c71,#d76d77@135".
// A name style is a fill that can end in "+glow". Anything that doesn't match is ignored.
(function (root) {
  const FILL = /^#[0-9a-f]{6}(,#[0-9a-f]{6}){0,2}(@(0|45|90|135|180))?$/;
  const validFill = (v) => typeof v === 'string' && FILL.test(v);
  const validStyle = (v) => typeof v === 'string' && validFill(v.replace(/\+glow$/, ''));
  const stops = (v) => v.replace(/[@+].*$/, '').split(',');
  const angle = (v) => Number((/@(\d+)/.exec(v) || [0, 90])[1]);
  const css = (colors, deg) => (colors.length > 1 ? `linear-gradient(${deg}deg,${colors.join(',')})` : colors[0]);
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const hex = (c) => '#' + c.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
  const light = (h) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // Moves a color toward black or white just far enough to be readable on the background.
  function readable(color, bg, need = 4.5) {
    const to = contrast('#ffffff', bg) >= contrast('#000000', bg) ? '#ffffff' : '#000000';
    for (let t = 0; t <= 1; t += 0.05) { const c = mix(color, to, t); if (contrast(c, bg) >= need) return c; }
    return to;
  }
  const average = (list) => hex([0, 1, 2].map((i) => list.reduce((n, c) => n + rgb(c)[i], 0) / list.length));
  const DARK = '#17222b', WHITE = '#ffffff';
  const inkOn = (list) => { const worst = (k) => Math.min(...list.map((c) => contrast(k, c))); return worst(WHITE) >= worst(DARK) ? WHITE : DARK; };

  // Turns someone's choices into the variables app.css uses. No choices means the normal Liberty look.
  function themeVars(t) {
    const v = {};
    const accent = validFill(t.accent) ? t.accent : '', accents = accent ? stops(accent) : ['#63b9f0'];
    let base = '#3a3e44', text = WHITE, dark = true;
    if (validFill(t.bg)) {
      const raw = stops(t.bg);
      text = inkOn(raw); dark = text === WHITE;
      // If a gradient runs from very dark to very light, the far end is pulled in so text stays readable on all of it.
      const fit = raw.map((c) => { for (let k = 0; k <= 1; k += 0.04) { const x = mix(c, dark ? '#000000' : '#ffffff', k); if (contrast(text, x) >= 6.5) return x; } return dark ? '#000000' : '#ffffff'; });
      base = average(fit);
      Object.assign(v, { bg: css(fit, angle(t.bg)), bar: fit[0], text, card: dark ? '#ffffff1f' : '#ffffffb3', line: dark ? '#ffffff3b' : mix(base, DARK, 0.22),
        dim: mix(text, base, dark ? 0.17 : 0.24), made: mix(text, base, dark ? 0.22 : 0.3), field: dark ? '#0000003d' : '#ffffffd9', form: dark ? '#ffffff14' : '#ffffff80', pop: dark ? mix(base, WHITE, 0.12) : mix(base, WHITE, 0.6),
        panel: dark ? '#ffffff0d' : '#ffffff66', err: dark ? '#ffc2b8' : '#a3180c', sel: dark ? WHITE : DARK, onsel: dark ? '#1d2024' : WHITE, inv: dark ? '1' : '0', shade: dark ? '#15171ab3' : '#3a3e4480', scheme: dark ? 'dark' : 'light' });
      if (!dark) v.edge = 'drop-shadow(0 0 1px #17222b) drop-shadow(0 0 3px #17222b66)';
    }
    if (accent || v.bg) {
      const a = average(accents), on = inkOn(accents), fit = accents.map((c) => { for (let k = 0; k <= 1; k += 0.04) { const x = mix(c, on === WHITE ? '#000000' : '#ffffff', k); if (contrast(on, x) >= 4.5) return x; } return c; });
      const tab = mix(base, a, dark ? 0.38 : 0.3);
      Object.assign(v, { accent: css(fit, accent ? angle(accent) : 90), accentc: average(fit), on, tab, ontab: inkOn([tab]), tint: mix(base, a, 0.22), tintline: mix(base, a, 0.6) });
    }
    const glow = validFill(t.hover) ? stops(t.hover)[0] : dark ? '' : average(accents);
    if (glow) v.glow = `0 0 0 1px ${glow}a6,0 0 16px ${glow}73`;
    if (validFill(t.blob)) v.blob = stops(t.blob)[0]; else if (!dark) v.blob = average(accents);
    if (validFill(t.made)) {
      const c = stops(t.made).map((x) => readable(x, base, 3.5));
      v.made = css(c, angle(t.made));
    }
    v.zoom = { small: '.92', large: '1.12' }[t.size] || '1';
    v.r = { sharp: '.25', round: '1.4' }[t.corners] || '1';
    return { vars: v, base, surface: dark ? mix(base, WHITE, 0.12) : mix(base, WHITE, 0.5), text, bar: v.bar || '#3a3e44' };
  }
  // Inline style for a name. Every viewer can have a different background, so the colors are checked against theirs.
  function nameCss(style, surface) {
    if (!validStyle(style)) return '';
    const c = stops(style).map((x) => readable(x, surface, 3));
    const glow = style.endsWith('+glow') ? `filter:drop-shadow(0 0 5px ${average(stops(style))}cc);` : '';
    return c.length > 1 ? `${glow}background:${css(c, angle(style))};-webkit-background-clip:text;background-clip:text;color:transparent` : `${glow}color:${c[0]}`;
  }

  const PRESETS = [
    ['Liberty', null, null], ['Dark', '#17191c', '#63b9f0'], ['Light', '#eef2f5', '#2f86c4'], ['Black', '#000000', '#ffffff'],
    ['Frost', '#dcecf8,#f6fbff@135', '#3b8fd6'], ['Torch', '#2b0d0b,#6b1a12@135', '#ff5a36,#ffb14a@90'], ['Ocean', '#06283d,#0f5f7f@135', '#47d1e8'], ['Midnight', '#0b1030,#25306b@135', '#8ea2ff'],
    ['Forest', '#10261b,#2c5a3c@135', '#8ddf7a'], ['Violet', '#21103f,#57308f@135', '#c79bff'], ['Sunset', '#3a1c4e,#8d2f56,#b4532f@135', '#ffb36b'], ['Crimson', '#2a0a12', '#ff5c72'],
    ['Rose', '#fdeaf0', '#c93f70'], ['Mint', '#e2f6ec,#f4fcf8@135', '#1f8a62'], ['Gold', '#201a0c', '#f0c14b,#ffe7a1@90'], ['Copper', '#2b1d16,#5f3b28@135', '#f09a63'],
    ['Neon', '#0d0f1c', '#ff3df0,#35e0ff@90'], ['Slate blue', '#26364a', '#8fc7ff'], ['Sand', '#f3ead9', '#a4601d'], ['Aurora', '#0a2630,#1b5a55,#3c3f86@135', '#7df5c5']
  ];
  const SOLIDS = ['#ffffff', '#c9d1d9', '#8a929b', '#4a515a', '#1f2327', '#000000', '#ff3b24', '#ff6b6b', '#e0245e', '#ff8ac0', '#ff8a3c', '#ffc2a1', '#ffc93c', '#fff0a3', '#b8e04a', '#4fc46a', '#1f7a4d', '#9ff0cf', '#2ec4b6', '#63b9f0', '#9ad8ff', '#2a6fd6', '#1c2f6e', '#7a6cff', '#b18cff', '#6a2fa0', '#e26bff', '#a4601d'];
  const GRADIENTS = ['#ff3b24,#ffb14a@90', '#ff512f,#dd2476@90', '#f953c6,#b91d73@90', '#ff9a9e,#fad0c4@90', '#f7971e,#ffd200@90', '#ffe7a1,#c9962c@90', '#a8e063,#56ab2f@90', '#11998e,#38ef7d@90', '#43cea2,#185a9d@90', '#63b9f0,#ffffff@90', '#36d1dc,#5b86e5@90', '#00c6ff,#0072ff@90', '#1c2f6e,#63b9f0@90', '#667eea,#a06bd6@90', '#8e2de2,#4a00e0@90', '#da22ff,#9733ee@90', '#ff3df0,#35e0ff@90', '#ff3b24,#ffffff,#63b9f0@90', '#ff6b6b,#ffc93c,#4fc46a@90', '#12c2e9,#c471ed,#f64f59@90', '#7df5c5,#63b9f0,#b18cff@90', '#232526,#6b747c@90', '#8a929b,#ffffff@90', '#000000,#ff3b24@90'];
  const api = { validFill, validStyle, stops, angle, css, mix, contrast, readable, themeVars, nameCss, PRESETS, SOLIDS, GRADIENTS };
  if (typeof module !== 'undefined') module.exports = api; else root.Theme = api;
})(globalThis);
