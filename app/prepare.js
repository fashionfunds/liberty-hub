// Copies the shared game list, art and fonts from the website into the app.
const fs = require('node:fs'), p = require('node:path');
const from = p.join(__dirname, '..', 'site'), to = p.join(__dirname, 'src', 'shared');
fs.mkdirSync(to, { recursive: true });
for (const f of ['games.json', 'hub.json', 'art.js', 'statue.svg', 'logo.svg', 'icon.png', 'fonts']) fs.cpSync(p.join(from, f), p.join(to, f), { recursive: true });
