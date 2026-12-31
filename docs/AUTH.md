# Accounts and sign-in

Until CHG-134 the site did its own sign-in in the browser. To check a
password, the page downloaded the account row, password hash included, and
compared it. It also made the six-digit email code itself and sent it through
EmailJS with keys built into the page. The database rules let anyone holding
the site's public key read, change and delete every row of every table.
That meant anyone could read every account's email, mobile number and
password hash, sign in as anyone, or wipe the gallery.

CHG-134 moves every decision to the server:

- **The Edge Function `auth`** checks passwords, makes, mails and checks the
  codes, and starts the Supabase Auth session. The browser only ever gets
  its own profile and its own session.
- **Database rules (row level security)** let a signed-in user read and
  change only their own rows. Signed-out visitors may only read the
  leaderboard, the gallery and designs published as public.

## How signing in works now

| Way in | Step 1 (server) | Step 2 (server) |
|---|---|---|
| Email, mobile or username + password | checks the password, mails a code | checks the code, starts the session |
| Create an account | checks the name and that the email is free, mails a code | checks the code and the password (8+ characters), creates the account, starts the session |
| Continue with email (no password) | mails a code | checks the code, creates the account if new, starts the session |
| Forgot password | mails a code if the account exists | checks the code; a new password can then be set within 10 minutes, once |

Each step returns a **ticket**: a random 43-character value that only the
browser holds. The database stores keyed hashes of the ticket and the code,
never the values. The limits:

- a code lives 5 minutes, and the whole step 30 minutes;
- 5 wrong codes end the step;
- a new code can be sent after 60 s, at most 5 codes per step, and only the
  newest code works;
- one email address can start at most 10 steps an hour;
- one address can make 20 requests a minute (`AUTH_PER_MINUTE`).

**Older passwords.** Accounts made before CHG-134 have a PBKDF2 hash in
`evtol_users.pw_hash`. At that account's first sign-in, the function checks
the password against the old hash. If it is right, it hands the password to
Supabase Auth and writes `auth` in `pw_hash`. Accounts without a password
sign in with an emailed code.

**Sessions.** The browser keeps the Supabase Auth access and refresh tokens
in `localStorage` (`evtol_session`). Every database call sends the access
token (`restHeaders()` in `src/lib/auth-api.js`), and the token is renewed
when it has less than a minute left. A session saved before CHG-134 has no
token, so it reads as signed out; the person signs in again once.

**Single sign-on** says "not available yet". The old "Continue with Google"
button never used Google; it was the emailed-code way in, and it is now
labelled "Continue with email".

## Files

| File | What it does |
|---|---|
| `supabase/functions/auth/index.ts` | Entry point: reads the secrets, talks to the database, Supabase Auth and EmailJS |
| `supabase/functions/auth/handler.js` | Every sign-in rule, with no Deno or network in it, so Node can test it |
| `supabase/functions/auth/pbkdf2.js` | Checks the pre-CHG-134 password hashes |
| `supabase/auth-schema.sql` | Adds what sign-in needs (re-runnable; changes no row except the gallery's old owner emails) |
| `supabase/rls-policies.sql` | The database rules, in one transaction |
| `supabase/rls-rollback.sql` | The rules as they were before CHG-134 |
| `supabase/rls-check.sql` | Tries the rules on a real database and keeps nothing (below) |
| `src/lib/auth-api.js` | The site's one way to the function, the saved session and the token |
| `src/AuthSystem.jsx` | The sign-in window and the profile |
| `validation/auth-function.mjs` | Tests the function, the hash check and the browser side (part of `npm test`) |
| `validation/rls-policies.mjs` | Tests the database rules as written (part of `npm test`) |

## The function's settings

Supabase gives every function `SUPABASE_URL`, `SUPABASE_SECRET_KEYS` and
`SUPABASE_PUBLISHABLE_KEYS`. These you set yourself, as function secrets:

| Secret | What it is |
|---|---|
| `EMAILJS_SERVICE_ID` | the EmailJS service id |
| `EMAILJS_TEMPLATE_ID` | the EmailJS template id; the template uses `{{to_email}}` and `{{otp_code}}` |
| `EMAILJS_PUBLIC_KEY` | the EmailJS public key |
| `EMAILJS_PRIVATE_KEY` | the EmailJS private key (Account → API keys) |
| `AUTH_TEST_MODE` | **staging only**: `example.test-only` makes the function return the code, instead of mailing it, for addresses ending in `@example.test`. Never set it on production |

Without the four EmailJS values the function answers 503 and does nothing.
In EmailJS, under Account → API Settings, allow server-side requests and
require the private key for them. While the old site is still live, choose
Hybrid, because its pages still send mail from the browser. Once production
runs CHG-134, choose Server-side: from then on no browser sends mail.

## Putting it on a Supabase project

Use this order. Each step leaves the live site working.

1. **Add what sign-in needs.** Run `supabase/auth-schema.sql` in the SQL
   editor (or `npx supabase db query --linked -f supabase/auth-schema.sql`).
   It only adds tables, columns and functions. The one change to existing
   rows: gallery entries whose owner field held the publisher's email get
   the account id instead, and the email is removed.
2. **Deploy the function** and set its secrets:

   ```
   npx supabase secrets set EMAILJS_SERVICE_ID=... EMAILJS_TEMPLATE_ID=... EMAILJS_PUBLIC_KEY=... EMAILJS_PRIVATE_KEY=...
   npx supabase functions deploy auth --use-api --no-verify-jwt
   ```

   `--no-verify-jwt` is needed because signed-out visitors call it. The
   function checks the user's token itself where one is needed (changing a
   password).
3. **Publish the site** built from CHG-134 or later.
4. **Switch the rules on.** Run `supabase/rls-policies.sql`. From then on
   an older build of the site can no longer read the account table. That is
   why the site goes first.
5. In Authentication → Sign In / Providers, turn off **Allow new users to
   sign up**. Accounts are made only by the function.

**Going back.** `supabase/rls-rollback.sql` puts back the 23 rules the
production database had on 2026-12-30. Run it only if the site must go back
to a build from before CHG-134. It reopens every table.

## Checking it

- `npm test` runs `validation/auth-function.mjs`, which tests the function
  under Node with an in-memory database, and `validation/rls-policies.mjs`,
  which reads the rules statement by statement. Each test also breaks its
  rules one at a time on purpose and fails if a break goes unnoticed.
- `supabase/rls-check.sql` tries the rules on a real database:

  ```
  npx supabase db query --remote=<project-ref> -f supabase/rls-check.sql
  ```

  It adds test rows for two accounts (`rlstest-` ids, `example.test`
  addresses). Then it acts as each of them and as a signed-out visitor, the
  way the site's requests do, in 88 checks. Example: A must not read, change
  or overwrite B's rows, and a viewer must not edit a session. It never
  keeps anything: there is no commit, and it always ends by raising an
  error, which undoes the whole run. A good run "fails" with
  `RLS CHECK PASSED: 88 checks (nothing kept)`. A broken rule stops it with
  `RLS CHECK FAILED:` and the name of the check. On staging on 2026-12-30 it
  passed. Three copies, each with one rule loosened on purpose, each failed
  at the check that rule guards.
- On staging with `AUTH_TEST_MODE`, the sign-in window is tried end to end
  with `@example.test` addresses. One real address is then tried by hand
  to see the mail arrive.
