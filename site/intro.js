// Opening animation: the statue falls together out of smoke, and the flame flies from the welcome text to the torch.
// It is skipped for links to a section, for people who turn animations off, and by any click, key or scroll.
{
  const root = document.documentElement, $ = (s) => document.querySelector(s);
  const svg = $('#lady svg'), flame = $('#lady .flame');
  const finish = () => { root.classList.remove('intro'); root.classList.add('lit'); };
  const T = { in: 0.35, build: 2.3, clear: 2.7, text: 3.25, fly: 3.45, land: 4.45, end: 5.1 };   // seconds
  const clamp = (v) => Math.min(1, Math.max(0, v)), mix = (a, b, t) => a + (b - a) * t;
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2), out = (t) => 1 - (1 - t) ** 3;
  const rnd = (a, b) => a + Math.random() * (b - a);

  async function play() {
    const box = document.createElement('div');
    box.id = 'introbox'; box.setAttribute('aria-hidden', 'true');
    box.innerHTML = '<canvas></canvas><canvas></canvas><p><span>Welcome to Liberty <b>Hub<i></i></b></span></p><svg id="spark" viewBox="85 6 54 82"></svg>';
    const spark = box.querySelector('svg'), slot = box.querySelector('i'), words = box.querySelector('p');
    spark.innerHTML = flame.innerHTML;
    document.body.append(box);
    const [stone, smoke] = box.querySelectorAll('canvas'), a = stone.getContext('2d'), b = smoke.getContext('2d');
    const dpr = Math.min(1.5, devicePixelRatio || 1), W = innerWidth, H = innerHeight, small = W < 700;
    stone.width = W * dpr; stone.height = H * dpr; smoke.width = W / 2; smoke.height = H / 2;

    // A picture of the statue without its flame, to cut into pieces.
    const copy = svg.cloneNode(true);
    copy.querySelectorAll('.halo,.flame').forEach((e) => e.remove());
    const m0 = svg.getScreenCTM(), S = m0.a * dpr, VX = 0, VY = -52, VW = 400, VH = 556;
    copy.setAttribute('width', VW * S); copy.setAttribute('height', VH * S);
    const pic = new Image();
    pic.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(copy));
    await pic.decode();
    const full = document.createElement('canvas'); full.width = Math.ceil(VW * S); full.height = Math.ceil(VH * S);
    const fx = full.getContext('2d', { willReadFrequently: true }); fx.drawImage(pic, 0, 0, full.width, full.height);

    // Uneven stone chunks: a bent grid, with some chunks split again.
    const cols = small ? 6 : 8, rows = small ? 9 : 12, x0 = 70, x1 = 356, y0 = 84, y1 = 505, gx = (x1 - x0) / cols, gy = (y1 - y0) / rows;
    const pt = [];
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) pt.push([x0 + c * gx + (c % cols ? rnd(-0.36, 0.36) * gx : 0), y0 + r * gy + (r % rows ? rnd(-0.36, 0.36) * gy : 0)]);
    const chunks = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * (cols + 1) + c, q = [pt[i], pt[i + 1], pt[i + cols + 2], pt[i + cols + 1]];
      for (const poly of Math.random() < 0.35 ? [[q[0], q[1], q[2]], [q[0], q[2], q[3]]] : [q]) {
        const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]), l = Math.min(...xs) - 1, t = Math.min(...ys) - 1, w = Math.max(...xs) + 1 - l, h = Math.max(...ys) + 1 - t;
        const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.ceil(w * S)); cv.height = Math.max(1, Math.ceil(h * S));
        const g = cv.getContext('2d', { willReadFrequently: true });
        const path = () => { g.beginPath(); poly.forEach((p, n) => g[n ? 'lineTo' : 'moveTo']((p[0] - l) * S, (p[1] - t) * S)); g.closePath(); };
        path(); g.fill(); g.lineWidth = 1.2; g.stroke();
        g.globalCompositeOperation = 'source-in'; g.drawImage(full, -(l - VX) * S, -(t - VY) * S);
        const d = g.getImageData(0, 0, cv.width, cv.height).data; let solid = 0;
        for (let n = 3; n < d.length; n += 16) if (d[n] > 100) solid++;
        if (solid < 6) continue;
        g.globalCompositeOperation = 'source-atop'; g.fillStyle = `rgba(40,58,74,${rnd(0, 0.34)})`; g.fillRect(0, 0, cv.width, cv.height);
        const cx = l + w / 2, cy = t + h / 2, high = (y1 - cy) / (y1 - y0);   // lower pieces land first
        chunks.push({ cv, cx, cy, w, h, sx: rnd(-0.03, 1.03) * W, sy: rnd(0.02, 1) * H, rot: rnd(-2.8, 2.8), size: rnd(0.85, 1.55), sway: rnd(0, 6.3), pace: rnd(0.5, 1.1), at: T.build + high * 0.85 + rnd(0, 0.15), take: rnd(0.75, 1) });
      }
    }

    // One soft, lumpy puff, reused for the whole cloud.
    const puff = document.createElement('canvas'); puff.width = puff.height = 256;
    const pg = puff.getContext('2d');
    for (let n = 0; n < 46; n++) {
      const ang = rnd(0, 6.3), far = rnd(0, 66), r = rnd(22, 60), x = 128 + Math.cos(ang) * far, y = 128 + Math.sin(ang) * far, g = pg.createRadialGradient(x, y, 0, x, y, r), v = Math.round(rnd(196, 255));
      g.addColorStop(0, `rgba(${v},${v},${v},.17)`); g.addColorStop(1, `rgba(${v},${v},${v},0)`);
      pg.fillStyle = g; pg.fillRect(0, 0, 256, 256);
    }
    const puffs = Array.from({ length: small ? 26 : 44 }, () => ({ x: rnd(-0.05, 1.05), y: rnd(0.08, 1.02), r: rnd(0.2, 0.42) * Math.max(W, H * 1.1), rot: rnd(0, 6.3), spin: rnd(-0.16, 0.16), dx: rnd(-26, 26), dy: rnd(-24, -4), from: rnd(0, 0.55), gone: rnd(0, 0.7), a: rnd(0.16, 0.34) }));

    let start = 0, skip = 0, last = false;
    const stop = () => { if (!skip) skip = performance.now(); };
    const on = ['wheel', 'touchstart', 'keydown', 'pointerdown', 'resize'];
    on.forEach((e) => addEventListener(e, stop, { passive: true }));
    words.classList.add('on');
    function frame(now) {
      start ||= now;
      const t = (now - start) / 1000, m = svg.getScreenCTM();
      if (skip || t >= T.end) {
        const k = clamp((now - (skip || start + T.end * 1000)) / 260);
        finish(); box.style.opacity = 1 - k;
        if (k < 1) return requestAnimationFrame(frame);
        on.forEach((e) => removeEventListener(e, stop)); box.remove(); return;
      }
      // Stone
      a.setTransform(dpr, 0, 0, dpr, 0, 0); a.clearRect(0, 0, W, H);
      const appear = out(clamp(t / 0.7));
      for (const c of chunks) {
        const k = ease(clamp((t - c.at) / c.take)), free = 1 - k, s = mix(c.size, 1, k) * m.a;
        const x = mix(c.sx + Math.sin(t * c.pace + c.sway) * 16, c.cx * m.a + m.e, k), y = mix(c.sy + Math.cos(t * c.pace * 0.9 + c.sway) * 13 + t * 9, c.cy * m.d + m.f, k) - Math.sin(k * Math.PI) * 46 * free;
        a.save(); a.globalAlpha = appear * mix(0.82, 1, k); a.translate(x, y); a.rotate((c.rot + Math.sin(t * 0.5 + c.sway) * 0.25) * free);
        a.drawImage(c.cv, -c.w * s / 2, -c.h * s / 2, c.w * s, c.h * s); a.restore();
      }
      // Smoke
      b.setTransform(0.5, 0, 0, 0.5, 0, 0); b.clearRect(0, 0, W, H);
      for (const p of puffs) {
        const k = out(clamp((t - p.from) / 0.9)), g = clamp((t - T.clear - p.gone) / 1.05), al = p.a * k * (1 - g) ** 1.6;
        if (al < 0.004) continue;
        const r = p.r * mix(0.7, 1, k) * (1 + g * 0.55), side = (p.x - 0.5) * g * W * 0.3;
        b.save(); b.globalAlpha = al; b.translate(p.x * W + p.dx * t + side, p.y * H + p.dy * t - g * 70); b.rotate(p.rot + p.spin * t); b.drawImage(puff, -r, -r, r * 2, r * 2); b.restore();
      }
      // Words, then the flame's flight to the torch
      if (t > T.text) words.classList.add('off');
      const s = slot.getBoundingClientRect(), f = flame.getBoundingClientRect(), k = ease(clamp((t - T.fly) / (T.land - T.fly)));
      const hgt = mix(s.height, f.height, k), x = mix(s.left + s.width / 2, f.left + f.width / 2, k), y = mix(s.top + s.height / 2, f.top + f.height / 2, k) - Math.sin(k * Math.PI) * Math.min(120, H * 0.14);
      const w = hgt * 54 / 82, flick = 1 + Math.sin(t * 17) * 0.035;
      spark.style.opacity = clamp((t - T.in) / 0.5);
      spark.style.width = w + 'px'; spark.style.height = hgt + 'px';
      spark.style.transform = `translate(${x - w / 2}px,${y - hgt / 2}px) rotate(${Math.sin(k * Math.PI) * 24 * Math.sign(f.left - s.left || 1)}deg) scale(${2 - flick},${flick})`;
      if (t >= T.land && !last) { last = true; root.classList.add('lit'); root.classList.add('settle'); }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  if (root.classList.contains('intro')) play().catch(() => { $('#introbox')?.remove(); finish(); });
}
