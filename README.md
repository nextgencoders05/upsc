# Sankalp UPSC

A mobile study app for UPSC Prelims practice. Start with a blank profile. Completed chapters, bookmarks, attempts, plans, study targets, theme and achievements belong to that profile. Scores are for personal practice. The bundled study material and answer bank are public, the browser computes scores, and the included mocks are short practice sets. Chapter and task time estimates contribute to the daily target. A running exam has a local draft and a wall-clock deadline.

## Choose a deployment

With no project configured, the app offers personal study on one browser. No password, account approval, cloud sync or administrator access is available in this mode. Clearing browser storage removes that profile. A configured deployment opens Supabase Auth and never falls back to device access on connection errors. On first approval, users with existing device progress can opt into importing it.

## Dedicated Supabase project

1. On a fresh project, enable email and password sign-in with email confirmation required. Set the Auth site URL to the deployed app URL including the trailing slash, and allow that exact redirect URL for confirmation and password recovery.
2. Apply `supabase/migrations/002_sankalp_accounts.sql`, then `supabase/migrations/003_sankalp_live.sql`, in the SQL editor. The old 001 script, seed and architecture guide describe the prototype. They are unnecessary for this schema.
   In Project Settings → Realtime, turn off **Allow public access** so only private channels are used. 003 adds the policies that decide who hears what.
3. In the private SQL editor, replace the placeholder below with the owner's verified address. Never put the actual address in a public source file.

```sql
insert into sankalp.owners(email)
values (lower('replace-with-owner@example.invalid')) on conflict do nothing;
```

4. Supply `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in a local build environment or configure the project URL and public publishable key in `src/lib/connection.ts`. Never use an elevated key. Rebuild and publish.
5. Confirm the owner email and sign in. Open the menu and choose Admin Dashboard. Other verified users appear in Student Approvals after signing in. The dashboard supports publishing chapters, questions, practice tests and reward settings. Students see newly published material straight away.
6. Test student sign-up, verification, approval, denial, password recovery, progress sync and logout on the actual deployment. The API checks the current verified account and approval status on each request. Progress made on two devices at once is merged automatically.

## Real-time updates

There is no Google sign-in. Students use email and password, or no account at all in device mode.

- **Across devices:** a chapter completed or a test submitted on a phone shows up on the laptop within a second. If both devices change progress at the same moment, the changes are merged (completed chapters, attempts, activities and tasks are combined) instead of one overwriting the other.
- **Approval:** a waiting student is let in the moment an admin approves them. Revoking access signs them out of the study area at once.
- **Study material:** published chapters, questions, tests and reward settings reach open apps without a reload.
- **Admins:** new access requests appear in Student Approvals as they arrive.
- **Offline:** the header shows Live, Saving, Connecting or Offline. Changes made offline save automatically on reconnect, and the app catches up when it returns to the foreground.
- **Device mode:** two tabs of the same browser stay in step.

Realtime messages only carry revision numbers. The app then re-reads data through `sankalp_portal`, which checks access on every request. Test the policies with `psql -v ON_ERROR_STOP=1 -f tests/live.sql` against a scratch Postgres database (never your Supabase project).

## Development and deployment

Use `npm ci` then `npm run dev`. To test the SQL in a separate embedded PostgreSQL instance run `npm install --no-save --package-lock=false @electric-sql/pglite@0.6.3` and `node tests/permissions.mjs` in a development checkout. The test provides a local Auth fixture and never connects to Supabase.

Pages serves the root of main. Edit `index.source.html` for template changes. Run `npm run build:pages` and commit the generated index and assets alongside source changes. Keep the OCR files, manifest, touch icons and .nojekyll in the root. Verify the deployed asset URLs after publication.

## Scan question paper

Run `npm ci` and `npm run build`. Publish the entire `dist` directory, including `ocr/`. The npm dev and build scripts copy the English OCR data and worker files automatically.

Choose **Scan question paper** on the home page or dashboard. On supported phones, **Open camera** requests the rear camera. Other browsers may show a file picker. Scan one printed English page at a time, or paste text. Check the transcript before continuing, especially diagrams and mathematical notation. Exact question matches use the local published question bank.

For AI answers or five new practice MCQs, enter a personal Gemini API key on a trusted deployment. Only the reviewed text goes to Google when you generate. Provider quotas and charges may apply. The key stays in component memory until cleared or the scanner closes. Never commit a shared key or add it to the frontend build. This feature does not require Supabase.
