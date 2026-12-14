# Sankalp UPSC 1.0.2

The app still starts in personal study mode when no project is linked. Existing browser and WebView progress remains tied to the original origin. Keep the app installed and keep its site data.

## Use on a single computer

Use a current Node.js 22 or 24 installation. In the extracted source directory run `npm ci`. The compiled Pages application is included. For local development run `npm run build` after source changes.

For the first launch, enter the initial administrator password privately. In PowerShell run the following.

```powershell
$secret = Read-Host 'Initial password' -AsSecureString
$env:INITIAL = [System.Net.NetworkCredential]::new('', $secret).Password
$env:STUDENT = Read-Host 'Student name'
try { npm run studio } finally { Remove-Item Env:INITIAL }
```

In Bash use the following.

```bash
read -rs -p "Initial password " INITIAL
read -r -p "Student name " STUDENT
INITIAL="$INITIAL" STUDENT="$STUDENT" npm run studio
unset INITIAL
```

Later launches need only `npm run studio`. Open http://127.0.0.1:4190 in a browser. Click Admin, enter the case-sensitive ID MAN9BHARA and the initial password, then change it. Use at least 12 characters including uppercase, lowercase and a digit. The server retains only the bcrypt verifier. Admin sessions last four hours. Logout before handing over the computer.

Studio runs real PostgreSQL through PGlite in the current OS user's home directory under .sankalp-private. It is designed for one trusted computer with one local study profile. Processes on this computer can access the learner API. Do not expose the port or proxy it. Studio has no cloud synchronization or Storage. It retains normalized papers and exam records locally. Cloud setup is separate. Reimport papers privately when moving from Studio to Supabase.

## Connect the website and Android app

1. Use a dedicated UPSC Supabase project. For a new database run 002_sankalp_accounts.sql, 003_sankalp_live.sql, 004_mock.sql and 005_mock_storage.sql in order. Skip previously applied migrations. Avoid the old prototype and seed files. Check that pgcrypto is in the extensions schema. For automatic unattended finalization enable pg_cron and schedule the final line of 005 once. Every exam RPC also enforces the deadline and finalizes expired attempts.
2. Add the verified owner's lowercase email privately to sankalp.owners. Provision the admin once using a bound parameter with a private SQL connection. Do not commit the personal setup file. Example parameterized statement follows.
```sql
insert into sankalp.mock_admin(login,secret)
values ('MAN9BHARA',extensions.crypt($1,extensions.gen_salt('bf',11)))
on conflict do nothing;
```
3. Configure the Auth redirect allowlist for your deployed website and verify the owner's email. Under Admin → Connect a dedicated Supabase project, enter the same project URL and publishable key on the site and on Android. Use the public publishable key only. For a preconfigured build set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY during the build. Never supply a service-role key. Admin → Project connection lets a paired device return to local mode.
4. Sign in via the existing account screen as the verified owner, then open Admin and rotate the initial password. Use the existing student approval process once for the learner. Auth is required for cloud access. The mock module adds no separate student registration. The existing learning catalog administration is separate from the protected mock-test dashboard.
5. In Question Papers choose Upload Question Paper. Import the private CSV or Excel file, name the paper and check all rows. PDF users should upload the numbered student paper first and then apply the separate key under Paste questions or enter an answer key. Review OCR, options, subject, chapter, marks and classification before publishing. English OCR works best on high-contrast single-column pages. Use A) to D) on separate lines. PDF rows without a difficulty field default to Medium. Use the spreadsheet to preserve the original difficulty distribution. The test uses one marking scheme across all rows. A positive penalty of 2/3 is deducted for each wrong answer.
6. Use Save as Draft for unfinished work. Save to Question Bank stores a draft whose questions can be selected for another test. Publish requires confirmation. Completed attempts retain their original snapshot. When instant results are off, use Student Results → Release result. The Cloud Storage bucket retains private originals with insert-only client permissions. Review retention in the project dashboard.
7. The student opens Mock Tests, reads the instructions, begins the timer and submits. Only answers that reach the server by the deadline count. Offline changes are queued on the device. Reopen the attempt to resume. Concurrent stale writes are rejected. Retry wrong questions creates a separate practice attempt while the parent test is active.

AI generation uses a personal Gemini key entered for the editor session. Review source material before sending it to Gemini. Batch generation depends on network access, model availability and quota. Check every generated answer before publication. For an imported question with a missing key, expand that question and choose Suggest answer with AI. Review the suggestion, then discard or confirm it. Unconfirmed proposals never enter the paper. Keep all answer keys and private imports outside the repository.

## Build and checks

- Run `npm run build:pages` and deploy the root directory with .nojekyll.
- Run `node tests/mocks.mjs /path/to/UPSC_History_100_Questions.csv` to check an in-memory PostgreSQL instance using the private CSV. Auth, Storage schema and Realtime delivery are local test doubles.
- For Android run `python prepare.py` in android after the web build, then `bash build.sh` on Linux. This uses JDK, ecj.jar, Android platform 35 under android-35 and Build Tools 35 under android-15. Restore signing.p12 and signpass privately from the original release environment. The build fails without the original signing files. Never generate a replacement for an in-place update.
