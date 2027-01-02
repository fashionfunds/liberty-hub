// Lightning and slashes of light behind the app. Each one appears once and fades, a few seconds apart, so nothing flickers.
// Nothing is drawn between them, or while another window (such as a game) is in front.
(function () {
  const canvas = document.querySelector('#storm'), g = canvas.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)');
  const SCALE = 0.5, GAP = { rare: [9, 16], normal: [4, 8], often: [1.8, 3.4] }, SIZE = { small: 0.6, normal: 1, large: 1.5 }, SPEED = { slow: 1.6, normal: 1, fast: 0.65 };
  const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v) => Math.min(1, Math.max(0, v)), ease = (t) => 1 - (1 - t) ** 3;
  let live = [], frame = 0, timer = 0, W = 0, H = 0, corner = -1, lastTry = 0;
  const resting = () => document.hidden || document.body.classList.contains('away') || still.matches;
  const fit = () => { W = innerWidth; H = innerHeight; canvas.width = Math.ceil(W * SCALE); canvas.height = Math.ceil(H * SCALE); };
  const tint = (c, a) => c + Math.round(clamp(a) * 255).toString(16).padStart(2, '0');

  // A new area each time: four corners, four sides and the middle.
  function area() {
    let n; do n = Math.floor(Math.random() * 9); while (n === corner); corner = n;
    return [(n % 3) * 0.5 * W * 0.84 + W * rnd(0, 0.16), Math.floor(n / 3) * 0.5 * H * 0.84 + H * rnd(0, 0.16)];
  }
  function slash(x, y, size) {
    const a = rnd(-0.95, -0.2) * (Math.random() < 0.5 ? 1 : -1) + (Math.random() < 0.5 ? Math.PI : 0), len = rnd(320, 620) * size, bend = rnd(-0.16, 0.16) * len, pts = [];
    for (let i = 0; i <= 40; i++) { const t = i / 40 - 0.5, b = bend * (1 - 4 * t * t); pts.push([x + Math.cos(a) * len * t - Math.sin(a) * b, y + Math.sin(a) * len * t + Math.cos(a) * b]); }
    return { kind: 'slash', lines: [{ pts, w: rnd(5, 9) * Math.sqrt(size) }], sweep: 0.34, life: 0.95 };
  }
  function bolt(x, y, size) {
    const walk = (px, py, a, len, rough) => { const pts = [[px, py]], n = Math.max(5, Math.round(len / 24)); let d = a; for (let i = 0; i < n; i++) { d = a + rnd(-rough, rough); px += Math.cos(d) * len / n; py += Math.sin(d) * len / n; pts.push([px, py]); } return pts; };
    const aim = Math.atan2(H / 2 - y, W / 2 - x) + rnd(-0.7, 0.7), len = rnd(300, 520) * size, trunk = walk(x, y, aim, len, 0.85), lines = [{ pts: trunk, w: 3.4 * Math.sqrt(size) }];
    for (let k = Math.round(rnd(2, 4)); k > 0; k--) { const at = trunk[Math.floor(rnd(0.2, 0.75) * trunk.length)]; lines.push({ pts: walk(at[0], at[1], aim + rnd(0.4, 1) * (Math.random() < 0.5 ? 1 : -1), len * rnd(0.2, 0.42), 0.8), w: 1.8 * Math.sqrt(size) }); }
    return { kind: 'bolt', lines, sweep: 0.16, life: 1.05 };
  }
  function strike() {
    const L = Look.get(), [x, y] = area(), kind = L.stormStyle === 'both' ? (Math.random() < 0.5 ? 'slash' : 'bolt') : L.stormStyle;
    live.push({ ...(kind === 'bolt' ? bolt : slash)(x, y, SIZE[L.stormSize]), x, y, r: rnd(260, 420) * SIZE[L.stormSize], born: performance.now(), pace: SPEED[L.stormSpeed], colors: Look.storm() });
    if (!frame) frame = requestAnimationFrame(draw);
  }
  // One filled shape per line, thin at the ends, so there are no seams when it is see-through.
  function stroke(line, from, to, fade, colors) {
    const P = line.pts, n = P.length - 1, at = (v) => { const i = Math.min(n - 1, Math.floor(v)), f = v - i; return [P[i][0] + (P[i + 1][0] - P[i][0]) * f, P[i][1] + (P[i + 1][1] - P[i][1]) * f]; };
    const a = from * n, b = to * n; if (b - a < 0.05) return;
    const run = [at(a)]; for (let i = Math.floor(a) + 1; i < b; i++) run.push(P[i]); run.push(at(b));
    const left = [], right = [], m = run.length - 1;
    run.forEach((p, i) => {
      const q = run[Math.max(0, i - 1)], r = run[Math.min(m, i + 1)], dx = r[0] - q[0], dy = r[1] - q[1], d = Math.hypot(dx, dy) || 1, t = i / m;
      const w = line.w / 2 * (line.taper ? Math.sin(Math.PI * t) : i === m ? 0.1 : 1 - t * 0.6);
      left.push([p[0] - dy / d * w, p[1] + dx / d * w]); right.unshift([p[0] + dy / d * w, p[1] - dx / d * w]);
    });
    const along = g.createLinearGradient(P[0][0], P[0][1], P[n][0], P[n][1]);
    colors.forEach((c, i) => along.addColorStop(colors.length > 1 ? i / (colors.length - 1) : 0, c));
    g.fillStyle = along; g.globalAlpha = fade; g.beginPath(); [...left, ...right].forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fill();
  }
  function draw(now) {
    g.setTransform(SCALE, 0, 0, SCALE, 0, 0); g.clearRect(0, 0, W, H);
    live = live.filter((s) => (now - s.born) / 1000 / s.pace < s.life);
    for (const s of live) {
      const t = Math.max(0, (now - s.born) / 1000 / s.pace), fade = clamp(t / 0.07) * (1 - clamp((t - s.sweep * 0.6) / (s.life - s.sweep * 0.6))) ** 1.7, mid = s.colors[Math.floor((s.colors.length - 1) / 2)];
      const glow = g.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r); glow.addColorStop(0, tint(mid, 0.55)); glow.addColorStop(0.4, tint(mid, 0.2)); glow.addColorStop(1, tint(mid, 0));
      g.globalAlpha = fade; g.fillStyle = glow; g.fillRect(s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
      const head = ease(clamp(t / s.sweep)), tail = s.kind === 'slash' ? clamp((t - s.sweep * 0.8) / (s.life - s.sweep * 0.8)) ** 1.4 * 0.9 : 0;
      for (const line of s.lines) { line.taper = s.kind === 'slash'; stroke(line, tail, head, fade, s.colors); }
    }
    g.globalAlpha = 1;
    frame = live.length ? requestAnimationFrame(draw) : 0;
  }
  function plan() {
    clearTimeout(timer); const L = Look.get();
    canvas.hidden = !L.storm; canvas.style.opacity = L.stormPower / 100; canvas.style.filter = L.stormBlur ? `blur(${L.stormBlur}px)` : 'none';
    if (!L.storm) { live = []; return; }
    const [a, b] = GAP[L.stormRate];
    timer = setTimeout(() => { if (!resting()) strike(); plan(); }, rnd(a, b) * 1000);
  }
  addEventListener('resize', fit); fit();
  // Shows one right away, so a change in Customize can be seen. At most about one a second.
  globalThis.Storm = { plan, show() { if (!Look.get().storm || still.matches || performance.now() - lastTry < 900) return; lastTry = performance.now(); strike(); } };
  plan();
})();
