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

test('announcements: only chosen people can post, everyone can heart once', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite(), sql = fs.readFileSync(path.join(__dirname, '../backend/announcements.sql'), 'utf8');
  const [owner, friend, stranger] = [1, 2, 3].map((n) => `00000000-0000-0000-0000-00000000000${n}`);
  await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key, email text); insert into auth.users values ('${owner}','me@x.y'),('${friend}','pal@x.y'),('${stranger}','who@x.y');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;`);
  await db.exec(sql); await db.exec(sql);
  const one = async (q, p) => Object.values((await db.query(q, p)).rows[0])[0];
  A.match(await one("select private.add_poster('ME@x.y','Liberty',true)"), /can now post/);
  A.match(await one("select private.add_poster('pal@x.y','Pal')"), /can now post/);
  A.match(await one("select private.add_poster('no@x.y','No')"), /No account/);
  const as = (role, uid = '') => db.exec(`reset role; set test.uid = '${uid}'; set role ${role}`);
  const send = () => one("select post_announcement('Hello all','Body')");
  await as('anon'); await A.rejects(send(), /denied/);
  await as('authenticated', stranger); await A.rejects(send(), /not_allowed/); A.equal(await one('select my_poster()'), null);
  await A.rejects(db.query("select private.add_poster('who@x.y','Me',true)"), /denied/);
  await as('authenticated', owner); const a = await send();
  await as('authenticated', friend); const b = await send();
  await A.rejects(db.query('select delete_announcement($1)', [a]), /not_allowed/);
  await as('anon');
  const heart = (d, on, id = a) => one('select heart_announcement($1,$2,$3)', [id, d, on]);
  A.equal(await heart(owner, true), 1); A.equal(await heart(owner, true), 1); A.equal(await heart(friend, true), 2); A.equal(await heart(owner, false), 1);
  await A.rejects(heart(owner, true, 999), /gone/);
  A.equal((await db.query('select id,title,body,author,hearts,created_at from announcements order by id')).rows[0].hearts, 1);
  await A.rejects(db.query('select author_id from announcements'), /denied/);
  await A.rejects(db.query('update announcements set hearts=999'), /denied/);
  await A.rejects(db.query('delete from announcements'), /denied/);
  await A.rejects((async () => { for (let i = 0; i < 70; i++) await heart(owner, i % 2 === 0); })(), /rate_limited/);
  await as('authenticated', owner); await db.query('select delete_announcement($1)', [b]); A.equal((await db.query('select id from announcements')).rows.length, 1);
  await db.exec('reset role'); await db.query("select private.remove_poster('pal@x.y')"); await as('authenticated', friend); await A.rejects(send(), /not_allowed/);
});

test('accounts: people only reach their own configs, with limits, and can delete everything', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite(), read = (f) => fs.readFileSync(path.join(__dirname, '../backend', f), 'utf8');
  const [a, b] = [1, 2].map((n) => `00000000-0000-0000-0000-00000000000${n}`);
  await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key, email text); insert into auth.users values ('${a}','a@x.y'),('${b}','b@x.y');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;`);
  await db.exec(read('announcements.sql')); await db.exec(read('accounts.sql')); await db.exec(read('accounts.sql'));
  const as = (role, uid = '') => db.exec(`reset role; set test.uid = '${uid}'; set role ${role}`);
  const save = (n, g = 'elden-ring', d = 'god=1') => db.query('select save_config($1,$2,$3)', [g, n, d]), rows = async (t = 'configs') => (await db.query(`select * from ${t}`)).rows;
  await as('anon'); await A.rejects(save('x'), /denied/); await A.rejects(rows(), /denied/);
  await as('authenticated', a);
  await save('Chaos'); await save('Chaos', 'elden-ring', 'god=0'); A.equal((await rows()).length, 1); A.equal((await rows())[0].data, 'god=0');
  for (let i = 0; i < 9; i++) await save('c' + i);
  await A.rejects(save('one more'), /too_many/); await save('Chaos'); await A.rejects(save('x', '../bad')); await A.rejects(save('big', 'hitman-3', 'x'.repeat(40000)));
  await db.query("select save_favorites('{elden-ring,hitman-3}')"); await A.rejects(db.query("select save_favorites('{\"<b>\"}')"), /not_allowed/);
  await A.rejects(db.query(`insert into configs(user_id,game,name,data) values ('${b}','x','y','z')`), /denied/);
  await as('authenticated', b); A.equal((await rows()).length, 0); A.equal((await rows('favorites')).length, 0);
  await db.query('delete from configs'); await as('authenticated', a); A.equal((await rows()).length, 10);
  await db.query('select delete_account()'); A.equal((await rows()).length, 0);
  await db.exec('reset role'); A.deepEqual((await rows('auth.users')).map((u) => u.id), [b]); A.equal((await rows()).length, 0);
});
test('settings files are cleaned', () => {
  A.equal(c.cleanSettings('god=1\r\nbind=god=112\nbad line\n\u0007=1\nmem=spot|3.5\n'), 'god=1\nbind=god=112\nmem=spot|3.5\n');
  A.equal(c.cleanSettings(''), ''); A.equal(c.cleanCatalog({ games: [{ id: 'a', name: 'A', steamAppId: 1, settingsFolder: '../Windows' }] })[0].settingsFolder, '');
});

test('display names', () => {
  A.equal(c.checkName('  Night   Owl '), 'Night Owl'); A.equal(c.checkName('Zoë 47'), 'Zoë 47');
  for (const bad of ['', 'a', 'x'.repeat(25), '---', 'me@mail.com', '\u200b\u200b\u200b']) A.throws(() => c.checkName(bad));
  A.deepEqual(c.accountFrom({ email: 'me@x.y', user_metadata: { name: 'me@x.y' } }), { name: '', suggested: '' });
  A.deepEqual(c.accountFrom({ user_metadata: { display_name: 'Owl', full_name: 'Other' } }), { name: 'Owl', suggested: 'Owl' });
  A.deepEqual(c.accountFrom({ user_metadata: { full_name: 'Other' } }), { name: '', suggested: 'Other' });
});

test('name accounts: the app and the database agree on the sign-in, and the owner tools work', async () => {
  A.equal(c.loginEmail('  Night   Owl '), 'night.owl@fashionfunds.github.io'); A.equal(c.loginEmail('A_b-9'), 'a_b-9@fashionfunds.github.io');
  for (const bad of ['', 'ab', 'x'.repeat(21), 'a.b', 'me@x.y', '-abc', 'abc ​', 'Zoë']) A.throws(() => c.loginEmail(bad));
  const hub = { supabaseUrl: 'https://x', supabaseKey: 'k' }, say = (status, body) => async () => new Response(JSON.stringify(body), { status });
  await A.rejects(c.createAccount(hub, 'Owl', 'short'), /8 characters/); await A.rejects(c.createAccount(hub, 'Night Owl', 'night owl'), /same as/);
  await A.rejects(c.createAccount(hub, 'Owl', 'long enough', say(422, { error_code: 'user_already_exists' })), /taken/);
  await A.rejects(c.createAccount(hub, 'Owl', 'long enough', say(200, { id: 1 })), (e) => e.service === true);
  await A.rejects(c.nameSignIn(hub, 'Owl', 'nope', say(400, { error_code: 'invalid_credentials' })), (e) => /do not match/.test(e.message) && !e.service);
  A.equal((await c.createAccount(hub, 'Owl', 'long enough', say(200, { access_token: 'a', refresh_token: 'b', expires_in: 3600 }))).token, 'a');
  const { PGlite } = await import('@electric-sql/pglite'), { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto');
  const db = new PGlite({ extensions: { pgcrypto } }), read = (f) => fs.readFileSync(path.join(__dirname, '../backend', f), 'utf8'), id = '00000000-0000-0000-0000-000000000001';
  await db.exec(`create role anon; create role authenticated; create schema auth; create schema extensions; create extension pgcrypto schema extensions; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key, email text, encrypted_password text, updated_at timestamptz); create table auth.sessions (user_id uuid);
    insert into auth.users values ('${id}', '${c.loginEmail('Night Owl')}', 'old'); insert into auth.sessions values ('${id}');
    create function auth.uid() returns uuid language sql stable as $$ select '${id}'::uuid $$;`);
  await db.exec(read('announcements.sql')); await db.exec(read('accounts.sql')); await db.exec(read('accounts.sql'));
  const one = async (q) => Object.values((await db.query(q)).rows[0])[0];
  A.match(await one("select private.add_poster(' night  OWL ', 'Liberty', true)"), /can now post/); A.match(await one("select private.add_poster('Nobody', 'X')"), /No account/);
  A.equal((await one('select my_poster()')).owner, true);
  A.match(await one("select private.reset_password('Night Owl', 'brand-new-pass')"), /changed/); A.match(await one("select private.reset_password('Night Owl', 'x')"), /at least 8/);
  A.equal(await one("select encrypted_password = extensions.crypt('brand-new-pass', encrypted_password) from auth.users"), true); A.equal(Number(await one('select count(*) from auth.sessions')), 0);
  await db.exec('set role authenticated'); await A.rejects(db.query("select private.reset_password('Night Owl', 'hacked-pass')"), /denied/);
});

test('open chat: accounts only, real names, removing, moderators, blocking and limits', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite(), read = (f) => fs.readFileSync(path.join(__dirname, '../backend', f), 'utf8');
  const [own, mod, ann, bad] = [1, 2, 3, 4].map((n) => `00000000-0000-0000-0000-00000000000${n}`);
  const user = (id, name, shown = name) => `('${id}','${c.loginEmail(name)}','{"display_name":"${shown}"}')`;
  await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, encrypted_password text, updated_at timestamptz); insert into auth.users values ${user(own, 'Liberty')},${user(mod, 'Night Owl')},${user(ann, 'Ann_9')},${user(bad, 'Faker', 'Liberty')};
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;`);
  for (const f of ['schema.sql', 'announcements.sql', 'accounts.sql', 'chat.sql', 'chat.sql']) await db.exec(read(f));
  await db.query("select private.add_poster('Liberty','Liberty team',true)");
  const as = (uid) => db.exec(`reset role; set test.uid = '${uid}'; set role ${uid ? 'authenticated' : 'anon'}`);
  const one = async (q, p) => Object.values((await db.query(q, p)).rows[0])[0];
  const send = (t) => one('select chat_send($1)', [t]), log = (rev = 0) => one('select chat_read($1)', [rev]);
  const rest = () => db.exec("reset role; update private.chat set created_at = created_at - interval '11 seconds'");
  await as(''); await A.rejects(log(), /denied/); await A.rejects(send('hi'), /denied/); await A.rejects(db.query('select * from private.chat'), /denied/);
  await as(ann); const a1 = await send('  hi\nall \u202E😀👨‍👩‍👧 <b>x</b> '); const first = await log();
  A.deepEqual(first.messages.map((m) => [m.name, m.body, m.mine, m.role, m.style]), [['Ann_9', 'hi all 😀👨‍👩‍👧 <b>x</b>', true, '', null]]);
  for (const t of ['', '   ', '\u200b\u200d', '\n\n']) await A.rejects(send(t), /chat_empty/); await A.rejects(send('x'.repeat(501)), /chat_long/);
  await as(bad); const b1 = await send('I am Liberty'); const inc = await log(first.rev);
  A.deepEqual(inc.messages.map((m) => [m.id, m.name]), [[b1, 'faker']]);   // a changed display name does not let anyone pose as the owner
  A.equal((await log(inc.rev)).messages.length, 0);
  for (let i = 0; i < 4; i++) await send('spam' + i); await A.rejects(send('spam'), /rate_limited/);
  await A.rejects(db.query('select chat_remove($1)', [a1]), /not_allowed/); await A.rejects(db.query("select chat_mod('Faker',true)"), /not_allowed/); await A.rejects(db.query('select chat_people()'), /not_allowed/);
  await as(own); const o1 = await send('Welcome'); await db.query("select chat_mod('night owl', true)"); await A.rejects(db.query("select chat_mod('Nobody1', true)"), /no_person/); await A.rejects(db.query("select chat_block('Liberty', true)"), /is_owner/);
  A.equal((await log()).role, 'owner');
  await as(mod); const at = (await log()).rev; await db.query('select chat_remove($1)', [b1]); await A.rejects(db.query('select chat_remove($1)', [o1]), /not_allowed/); await A.rejects(db.query("select chat_block('Ann_9', true)"), /not_allowed/);
  await as(ann); A.deepEqual((await log(at)).messages, [{ id: b1, removed: true }]);
  await as(own); await db.query("select chat_block('Faker', true, true)"); A.deepEqual(await one('select chat_people()'), { mods: ['Night Owl'], blocked: ['faker'] });
  A.deepEqual((await log()).messages.map((m) => m.body), ['hi all 😀👨‍👩‍👧 <b>x</b>', 'Welcome']);
  await rest(); await as(bad); await A.rejects(send('back'), /chat_blocked/); A.deepEqual(await log(), { role: 'blocked', rev: 0, messages: [] }); A.equal(Number(await one('select chat_top()')), 0);
  await as(own); await db.query("select chat_block('Faker', false)"); await as(bad); await send('thanks');
  await as(ann); for (const s of ['red', '#fff', '#ff0000;x', '#ff0000,#00ff00,#0000ff,#ffffff', '#ff0000@33']) await A.rejects(db.query('select save_style($1)', [s]), /not_allowed/);
  const before = (await log()).rev; await db.query("select save_style('#ff0000,#00ff00@90+glow')"); A.equal(await one('select my_style()'), '#ff0000,#00ff00@90+glow'); await A.rejects(db.query("select save_style('#ff0000')"), /rate_limited/);
  A.deepEqual((await log(before)).messages.map((m) => [m.id, m.style]), [[a1, '#ff0000,#00ff00@90+glow']]);   // old messages change color for everyone
  await db.query("select post_entry_signed('suggestion','Add a game','','')"); await as(''); await A.rejects(db.query("select post_entry_signed('suggestion','Add a game','','')"), /denied/); await db.query("select post_entry('suggestion','No name','','','')");
  const list = await one("select feed('suggestion')"); A.deepEqual(list.map((e) => [e.name, e.style]).sort(), [['', null], ['Ann_9', '#ff0000,#00ff00@90+glow']]); A.ok(!JSON.stringify(list).includes(ann));
  await as(own); await db.query("select post_announcement('Hello','')"); A.equal((await one("select feed('news')"))[0].author, 'Liberty team'); await A.rejects(db.query("select feed('users')"), /not_allowed/);
  await as(ann); await db.query('select delete_account()'); await as(own); A.ok(!(await log()).messages.some((m) => m.name === 'Ann_9')); await A.rejects((async () => { await as(ann); await log(); })(), /not_allowed/);
});

test('themes: saved colors are checked, and text stays readable on every preset and on awkward choices', () => {
  const T = require('./src/theme');
  for (const bad of ['red', '#fff', '#12345g', '#ffffff;}', 'url(x)', '#ffffff,#000000@17', null, 5]) A.equal(T.validFill(bad), false);
  A.ok(T.validStyle('#ffffff,#000000@90+glow')); A.equal(T.nameCss('#fff;background:url(x)', '#000000'), '');
  const mixes = [...T.PRESETS.map(([n, bg, accent]) => ({ n, bg, accent })), ...['#000000,#ffffff@90', '#ffffff,#000000,#ff0000@45', '#808080', '#ffff00', '#7f7f00,#00ffff@0'].flatMap((bg) => ['#ffffff', '#000000', '#ffff00', '#777777', '#ff0000,#ffffff@90'].map((accent) => ({ n: bg + accent, bg, accent })))];
  const over = (top, under) => T.mix(under, top.slice(0, 7), top.length > 7 ? parseInt(top.slice(7), 16) / 255 : 1);
  for (const m of mixes) {
    const { vars: v } = T.themeVars(m); if (!v.bg) continue;
    for (const s of v.bg.match(/#[0-9a-f]{6}/g)) { const panel = over(v.panel, s), card = over(v.card, panel); for (const [k, ink] of [['text', v.text], ['dim', v.dim]]) A.ok(T.contrast(ink, card) >= (k === 'text' ? 4.5 : 3.4), `${m.n} ${k} ${T.contrast(ink, card).toFixed(2)}`); }
    for (const s of v.accent.match(/#[0-9a-f]{6}/g)) A.ok(T.contrast(v.on, s) >= 4.4, `${m.n} button`);
    A.ok(T.contrast(v.ontab, v.tab) >= 4, `${m.n} tab ${T.contrast(v.ontab, v.tab)}`);
  }
  for (const p of [...T.SOLIDS, ...T.GRADIENTS]) { A.ok(T.validFill(p), p); for (const bg of ['#24272b', '#f4f7f9', '#505660']) for (const s of T.stops(p)) A.ok(T.contrast(T.readable(s, bg, 4), bg) >= 4, p + bg); }
});
