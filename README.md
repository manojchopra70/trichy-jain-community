# Trichy Jain Community family directory

- `docs/index.html`: what families see. Opens only with their private link, surname and last 4 digits of a mobile we have.
- `docs/admin.html`: the office. Dashboard with filters and counts. Send on WhatsApp, review changes, approve, import and download Excel.
- `supabase/schema.sql`: the database and all privacy rules.

## Putting it online (once)
1. Create a new Supabase project used only for this. Run `supabase/schema.sql` in its SQL editor.
2. In Authentication, turn off public sign-ups and add one user (email and strong password) for each office person.
3. For each of them run: `insert into admins select id from auth.users where email = 'THEIR EMAIL';`
4. Put the project URL and publishable key in `docs/config.js`.
5. The web pages are served from the `docs` folder (GitHub Pages: branch `main`, folder `/docs`).
6. Open `/admin.html`, sign in, choose Excel, and import the sheet.

Never upload the Excel files or screenshots of real families; `.gitignore` keeps them out.

## Trying it on a computer
`npm install`, then `npm run demo`. Data disappears when it stops. `npm test` checks the privacy rules;
after changing anything in `docs`, run `npm run version` so open office pages update themselves;
`node tests/journey.cjs folder` walks through everything in a browser.
