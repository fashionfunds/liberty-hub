// Black smoke that rises through "How it works". It is drawn small and stretched, which makes it soft and keeps it light,
// and it only runs while that part of the page is on screen.
{
  const box = document.querySelector('.say-more'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas'); canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
  const plain = () => { canvas.parentNode?.remove(); box.classList.add('nosmoke'); };   // no WebGL: a still haze instead
  const SHADER = `precision highp float; uniform vec2 size; uniform float t;
    vec2 dir(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); float a = 6.2832 * fract((q.x + q.y) * q.z); return vec2(cos(a), sin(a)); }
    float noise(vec2 p){ vec2 i = floor(p), f = fract(p), u = f*f*f*(f*(f*6.-15.)+10.); vec2 x = vec2(1, 0);
      return .5 + .72 * mix(mix(dot(dir(i), f), dot(dir(i+x), f-x), u.x), mix(dot(dir(i+x.yx), f-x.yx), dot(dir(i+x.xx), f-x.xx), u.x), u.y); }
    float fbm(vec2 p){ return .57 * noise(p) + .29 * noise(mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3) + .14 * noise(mat2(1.1, 3.8, -3.8, 1.1) * p + 3.1); }
    void main(){
      float h = gl_FragCoord.y / size.y;
      vec2 p = gl_FragCoord.xy / 68. * vec2(2., 1.5);                 // taller than wide, so it licks upward like a flame
      vec2 rise = vec2(0., t * .26);
      vec2 sway = vec2(noise(p * .7 - rise * .7 + 4.), noise(p * .7 - rise * .5 + 19.)) - .5;
      vec2 curl = vec2(fbm(p + 1.5 * sway - rise * .9 + 1.7), fbm(p + 1.5 * sway - rise * .8 + 8.3)) - .5;
      float d = fbm(p * vec2(1., .8) + 1.7 * curl + .8 * sway - rise);
      float body = smoothstep(.3, .74, d + (.5 - h) * .14);            // thicker at the bottom, thinner wisps at the top
      gl_FragColor = vec4(0., 0., 0., .12 + .74 * body);
    }`;
  const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const start = () => {
    const prog = gl.createProgram();
    gl.attachShader(prog, make(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }')); gl.attachShader(prog, make(gl.FRAGMENT_SHADER, SHADER));
    gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return plain();
    gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    const size = gl.getUniformLocation(prog, 'size'), time = gl.getUniformLocation(prog, 't');
    let clock = 20, last = 0, frame = 0, seen = false;
    const paint = () => { gl.uniform1f(time, clock); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const fit = () => { const k = 5, w = Math.max(2, Math.round(canvas.clientWidth / k)), h = Math.max(2, Math.round(canvas.clientHeight / k)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); } gl.uniform2f(size, w, h); paint(); };
    const step = (now) => { clock += Math.min(50, now - last) / 1000; last = now; paint(); frame = seen ? requestAnimationFrame(step) : 0; };
    new ResizeObserver(fit).observe(box);
    if (!still) new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen && !frame) { last = performance.now(); frame = requestAnimationFrame(step); } }).observe(box);
  };
  if (!gl) plain(); else { const clip = document.createElement('div'); clip.className = 'smoke'; clip.append(canvas); box.prepend(clip); canvas.addEventListener('webglcontextlost', plain); start(); }
}
