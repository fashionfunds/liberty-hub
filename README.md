# Liberty Hub

- `site/` is the website. `site/games.json` is the game list, and both the website and the app read it. `site/hub.json` holds the Discord link, download link, announcement and database details.
- `app/` is the Windows app.
- `backend/schema.sql` sets up the shared Suggestions and Issues lists.
- `tools/manage.mjs` adds and removes games and menus. Examples are at the top of the file.

## How changes go live
- Anything saved in `site/` on the `main` branch goes online by itself at https://fashionfunds.github.io/liberty-hub/. The app reads the game list from there, so a new game, menu or Discord link needs no new app.
- To release a new app, raise `version` in `app/package.json`. GitHub tests it, builds the installer on Windows and adds it to Releases. Then set the same `version` in `site/hub.json` so people see the update notice.
- Hide a bad post, or mark one planned or done, by editing `hidden` or `status` in the Supabase table editor.
- Choose who can post announcements in the Supabase SQL Editor: `select private.add_poster('Account name', 'Name to show');` or `select private.remove_poster('Account name');`. Use the display name they sign in with. `select private.reset_password('Name', 'new password');` resets a forgotten password.
- Only people with write access to this repository can change games, the site or the app.
- Never put a Supabase secret or service_role key in this repository. It is public.

## Building
In `app/`: `npm install`, `npm start` to try it, `npm test` for the tests, `npm run build` for the installer.
