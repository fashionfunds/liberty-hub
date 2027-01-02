// Original artwork for game tiles. Used by the website and the app.
// Set "art" in games.json to one of these names, or give the game an "image" instead.
(function () {
  const ring = (r, w, o) => `<circle cx="200" cy="112" r="${r}" fill="none" stroke="#fff" stroke-width="${w}" opacity="${o}"/>`;
  const ART = {
    rings: `<rect width="400" height="225" fill="#071722"/>${ring(150, 1, .18)}${ring(118, 1.5, .3)}${ring(64, 9, 1)}<circle cx="168" cy="92" r="46" fill="none" stroke="#8fd3ff" stroke-width="5"/><circle cx="232" cy="92" r="46" fill="none" stroke="#8fd3ff" stroke-width="5"/><circle cx="200" cy="146" r="46" fill="none" stroke="#8fd3ff" stroke-width="5"/><path d="M198 0h4v225h-4z" fill="#fff"/>`,
    coast: `<rect width="400" height="225" fill="#8fd3ff"/><circle cx="276" cy="112" r="52" fill="#fff"/><path d="M0 142h400v83H0z" fill="#0d3b57"/><path d="M226 156h100v5H226zM242 172h68v5h-68zM258 188h36v5h-36z" fill="#fff"/><path d="M0 225c10-58 74-82 150-60 34 10 56 34 62 60z" fill="#04090d"/><path d="M104 172c4-44 2-74-10-104l8-3c14 32 18 64 13 107z" fill="#04090d"/><path d="M98 68c-26-18-54-14-70 8 24-8 44-8 70-8zm0 0c-8-28-30-42-58-36 26 6 40 16 58 36zm0 0c6-28 28-42 56-34-26 6-38 16-56 34zm0 0c28-14 54-6 66 18-22-12-40-16-66-18zm0 0c-22 4-36 20-36 44 10-20 20-32 36-44zm0 0c22 6 32 22 30 46-8-22-16-34-30-46z" fill="#04090d"/>`
  };
  const fallback = `<rect width="400" height="225" fill="#0b2231"/><path d="M0 225L225 0h60L60 225zM130 225L355 0h20L150 225z" fill="#8fd3ff" opacity=".35"/>`;
  globalThis.gameArt = (name) => `<svg viewBox="0 0 400 225" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${Object.hasOwn(ART, name) ? ART[name] : fallback}</svg>`;
  // Favorites are kept on this device. One star component for the site and the app.
  const KEY = 'liberty-favorites';
  let favs = new Set();
  try { const v = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(v)) favs = new Set(v.filter((x) => typeof x === 'string')); } catch {}
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify([...favs])); } catch {} };
  globalThis.favList = () => [...favs];
  globalThis.setFavs = (ids) => { favs = new Set(ids); keep(); };
  globalThis.isFav = (id) => favs.has(id);
  globalThis.favStar = (g, changed) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'star';
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6L12 17l-5.4 2.9 1-6L3.200 9.600l6.1-.9z"/></svg>';
    const show = () => { const on = favs.has(g.id); b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', `Favorite ${g.name}`); b.title = on ? 'Remove from favorites' : 'Add to favorites'; };
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      favs.has(g.id) ? favs.delete(g.id) : favs.add(g.id);
      keep(); show(); changed?.(); globalThis.onFavs?.();
    });
    show(); return b;
  };
  // Real covers load from Steam's own servers. "image" in games.json replaces one.
  // If a cover can't load, the artwork above stays in its place.
  const steam = (id, file) => `https://cdn.cloudflare.steamstatic.com/steam/apps/${Number(id)}/${file}`;
  globalThis.gameCovers = (g, wide) => [...(g.image ? [g.image] : []), ...(wide ? [steam(g.steamAppId, 'library_hero.jpg')] : []), steam(g.steamAppId, 'header.jpg')];
  globalThis.fillArt = (box, g, wide) => {
    box.innerHTML = gameArt(g.art);
    const list = gameCovers(g, wide), img = new Image();
    img.alt = '';
    img.onload = () => box.replaceChildren(img);
    img.onerror = () => { if (list.length) img.src = list.shift(); };
    img.src = list.shift();
    return box;
  };
})();
