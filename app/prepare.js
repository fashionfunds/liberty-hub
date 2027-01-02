// Copies the shared game list, art and fonts from the website into the app.
const fs = require('node:fs'), p = require('node:path');
const from = p.join(__dirname, '..', 'site'), to = p.join(__dirname, 'src', 'shared');
fs.mkdirSync(to, { recursive: true });
for (const f of ['games.json', 'hub.json', 'art.js', 'statue.svg', 'logo.svg', 'icon.png', 'fonts']) fs.cpSync(p.join(from, f), p.join(to, f), { recursive: true });
// The statue and logo as drawings the app can recolor. Each gets its own ids so they don't clash on one page.
const inline = (f, k) => fs.readFileSync(p.join(from, f), 'utf8').replace(/id="(\w+)"/g, `id="${k}-$1"`).replace(/url\(#(\w+)\)/g, `url(#${k}-$1)`)
  .replace('<defs>', `<defs><linearGradient id="${k}-body" gradientUnits="userSpaceOnUse"></linearGradient>`).replace('<path fill="#fff" mask=', '<path class="body" fill="#fff" mask=');
fs.writeFileSync(p.join(to, 'statue.js'), `globalThis.DRAWINGS = ${JSON.stringify({ mark: inline('statue.svg', 'm'), logo: inline('logo.svg', 'l'), logo2: inline('logo.svg', 'w') })};\n`);
