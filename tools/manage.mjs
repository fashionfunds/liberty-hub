// Edit the game list. Run from the liberty-hub folder:
//   node tools/manage.mjs list
//   node tools/manage.mjs add <id> <steamAppId> "<Game name>" ["<Menu name>"] [--offline]
//   node tools/manage.mjs remove <id>
//   node tools/manage.mjs menu <id> <version> <menu.exe> <https download link> ["<what's new>"]
// Add --file=<path> to work on a different copy of the list.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const { cleanCatalog } = createRequire(import.meta.url)('../app/src/core.js');

const args = process.argv.slice(2);
const custom = args.find((x) => x.startsWith('--file='));
const file = custom ? custom.slice(7) : new URL('../site/games.json', import.meta.url);
const offline = args.includes('--offline');
const [cmd, id, ...a] = args.filter((x) => x !== '--offline' && x !== custom);
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
const die = (m) => { console.error(m); process.exit(1); };
const game = () => data.games.find((g) => g.id === id) || die(`No game with the id "${id}".`);

if (cmd === 'add') {
  if (data.games.some((g) => g.id === id)) die('That id is already used.');
  data.games.push({ id, name: a[1], menuName: a[2] || '', steamAppId: Number(a[0]), art: '', image: '', genres: [], tagline: '', summary: '', features: [], offlineOnly: offline, menu: null, settingsFolder: '' });
} else if (cmd === 'remove') {
  game();
  data.games = data.games.filter((g) => g.id !== id);
} else if (cmd === 'menu') {
  const g = game();
  if (a.length < 3) die('Give the version, the .exe file and the download link.');
  const b = fs.readFileSync(a[1]);
  if (b.toString('latin1', 0, 2) !== 'MZ') die('The menu must be a Windows .exe file.');
  g.menu = { version: a[0], url: a[2], sha256: crypto.createHash('sha256').update(b).digest('hex'), size: b.length, notes: a[3] || '' };
} else if (cmd === 'list') {
  for (const g of data.games) console.log(g.id, '|', g.name, '|', g.menu ? `menu ${g.menu.version}` : 'no menu yet');
  process.exit();
} else die('Use list, add, remove or menu. The examples are at the top of this file.');

const ok = cleanCatalog(data, { baseUrl: 'https://x.test/' });
if (ok.length !== data.games.length) die('Not saved: something in that entry is not valid. Check the id (small letters, numbers, dashes), name and Steam number.');
if (cmd === 'menu' && !ok.find((g) => g.id === id).menu) die('Not saved: check the version (like 1.0.0) and that the link starts with https.');
fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
console.log('Saved.');
