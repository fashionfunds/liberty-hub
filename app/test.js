// Every test works in new temporary folders and an in-memory database.
const test = require('node:test'), A = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const c = require('./src/core');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hub-'));
const bytes = Buffer.from('MZ' + 'x'.repeat(200000)), sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
const game = (o = {}) => ({ id: 'g', menu: { version: '1.0.0', url: 'https://x/y', sha256, size: bytes.length, ...o } });
const serve = async () => new Response(bytes);

test('catalog drops bad entries and unsafe values', () => {
  const g = (o) => ({ id: 'ok', name: 'N', steamAppId: 1, ...o });
  const r = c.cleanCatalog({ games: [g(), g(), g({ id: '../x' }), g({ id: 'b', steamAppId: '5' }), null,
    g({ id: 'c', menu: { version: '../1', url: 'https://a', sha256 } }), g({ id: 'd', menu: { version: '1.0', url: 'http://a', sha256 } }), g({ id: 'e', menu: { version: '1.0', url: 'https://a', sha256 } })] });
  A.deepEqual(r.map((x) => [x.id, !!x.menu]), [['ok', false], ['c', false], ['d', false], ['e', true]]);
  A.throws(() => c.cleanCatalog({}));
});

test('versions', () => {
  A.equal(c.compareVersions('1.10.0', '1.9.9'), 1);
  A.equal(c.compareVersions('1.0', '1.0.0'), 0);
  A.equal(c.compareVersions('1.0', '2'), -1);
});

test('finds installed games across Steam libraries', async () => {
  const a = tmp(), b = tmp();
  for (const d of [a, b]) fs.mkdirSync(path.join(d, 'steamapps', 'common', 'Game'), { recursive: true });
  const esc = (p) => p.replaceAll('\\', '\\\\'); // Steam doubles the backslashes in Windows paths
  fs.writeFileSync(path.join(a, 'steamapps/libraryfolders.vdf'), `"libraryfolders"{"0"{"path" "${esc(a)}"}"1"{"path" "${esc(b)}"}"2"{"path" "D:\\\\Gone"}}`);
  const m = (d, id, f, dir = 'Game') => fs.writeFileSync(path.join(d, `steamapps/appmanifest_${id}.acf`), `"AppState"{"appid" "${id}" "StateFlags" "${f}" "installdir" "${dir}"}`);
  m(a, 1, 4); m(b, 2, 6); m(b, 3, 2); m(b, 4, 4, 'Missing');
  A.deepEqual([...await c.findInstalled(a, [1, 2, 3, 4, 5])].sort(), [1, 2]);
  A.equal((await c.findInstalled('', [1])).size, 0);
});

test('menu: install, bad file, update, changed file, remove', async () => {
  const r = tmp(), p = [];
  await c.installMenu(r, game(), serve, (x) => p.push(x));
  A.equal(p.at(-1), 100);
  A.equal(await c.installedVersion(r, 'g'), '1.0.0');
  const first = await c.verifiedMenu(r, 'g');
  await A.rejects(c.installMenu(r, game({ version: '2.0.0', sha256: '0'.repeat(64) }), serve), /does not match/);
  A.equal(await c.installedVersion(r, 'g'), '1.0.0');
  await A.rejects(c.installMenu(r, game({ version: '2.0.0' }), async () => new Response('', { status: 404 })), /404/);
  await c.installMenu(r, game({ version: '2.0.0' }), serve);
  A.equal(await c.installedVersion(r, 'g'), '2.0.0');
  A.ok(!fs.existsSync(first));
  fs.appendFileSync(await c.verifiedMenu(r, 'g'), 'bad');
  await A.rejects(c.verifiedMenu(r, 'g'), /changed/);
  await c.removeMenu(r, 'g');
  A.equal(await c.installedVersion(r, 'g'), '');
  await A.rejects(c.removeMenu(r, '../..'));
});

test('game list tool, on a temporary copy', () => {
  const d = tmp(), list = path.join(d, 'games.json'), exe = path.join(d, 'm.exe');
  fs.writeFileSync(list, '{"games":[]}');
  fs.writeFileSync(exe, 'MZabc');
  const run = (...a) => spawnSync(process.execPath, [path.join(__dirname, '../tools/manage.mjs'), `--file=${list}`, ...a]).status;
  const games = () => JSON.parse(fs.readFileSync(list, 'utf8')).games;
  A.equal(run('add', 'demo', '10', 'Demo'), 0);
  A.equal(run('add', 'demo', '10', 'Demo'), 1);
  A.equal(run('add', 'Bad Id', '10', 'Demo'), 1);
  A.equal(run('menu', 'demo', '1.0.0', exe, 'http://a.b/m.exe'), 1);
  A.equal(run('menu', 'demo', '1.0.0', exe, 'https://a.b/m.exe'), 0);
  A.equal(games()[0].menu.size, 5);
  A.equal(run('remove', 'demo'), 0);
  A.equal(games().length, 0);
});

test('database rules, against an in-memory Postgres', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite(), sql = fs.readFileSync(path.join(__dirname, '../backend/schema.sql'), 'utf8');
  await db.exec('create role anon; create role authenticated;');
  await db.exec(sql);
  await db.exec(sql);
  await db.exec('set role anon');
  const ip = (x) => db.query(`select set_config('request.headers',$1,false)`, [JSON.stringify({ 'cf-connecting-ip': x })]);
  const post = (t = 'Hello') => db.query('select post_entry($1,$2,$3,$4,$5)', ['suggestion', t, '', '', '']);
  await ip('1');
  for (let i = 0; i < 5; i++) await post();
  await A.rejects(post(), /rate_limited/);
  await ip('2');
  await post();
  await A.rejects(post('x'));
  await A.rejects(post('y'.repeat(101)));
  A.equal((await db.query('select * from entries')).rows.length, 6);
  await A.rejects(db.query("insert into entries(kind,title) values('issue','abc')"), /denied/);
  await A.rejects(db.query("update entries set title='zzz'"), /denied/);
  await A.rejects(db.query('select * from private.posts'), /denied/);
  await db.exec('reset role; update entries set hidden=true where id=1; set role anon');
  A.equal((await db.query('select * from entries')).rows.length, 5);
});
