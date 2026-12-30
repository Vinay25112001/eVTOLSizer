# The AI features and their key

The AI assistant, the component lookup and the regulation check use Groq's
models. Until CHG-131 the site called Groq straight from the browser with
`VITE_GROQ_KEY`. Vite writes every `VITE_*` value into the built site, so
anyone could copy that key from evtolsizer.live and use it.

The site now calls a Supabase Edge Function, `ai-chat`. The function holds
the Groq key as a server secret, `GROQ_API_KEY`, and forwards only what the
site needs:

- one of the two models in `src/lib/ai-model.js`;
- 1 to 12 messages of plain text, at most 30,000 characters each and
  60,000 in all;
- at most 2,000 completion tokens.

Everything else (streaming, tools, other settings) is dropped. The site
reaches the function with the Supabase URL and public key it already uses
for accounts, so it needs no new setting.

| File | What it does |
|---|---|
| `supabase/functions/ai-chat/index.ts` | Entry point: reads the secrets, calls Groq |
| `supabase/functions/ai-chat/handler.js` | Answers each request: refusals, limits, errors, CORS |
| `supabase/functions/ai-chat/policy.js` | What may be sent to Groq |
| `src/lib/ai-client.js` | The site's one way to the function |
| `validation/ai-proxy.mjs` | The gate that checks all of the above (part of `npm test`) |

## Setting it up (once per Supabase project)

Do this for production, and again for the staging project when it exists.
Staging can have its own Groq key, so each key can be revoked on its own.

You need Node (already installed for this project). The Supabase CLI runs
through `npx`, so nothing else is installed. Docker is not needed: the
Supabase docs say the CLI falls back to deploying through its API when
Docker is missing, and `--use-api` asks for that directly.

1. **Make a new Groq key.** In the Groq console, open API Keys and create
   one. Do not put it in any file in the repository or in a GitHub secret.

2. **Deploy the function**, from the repository root:

   ```
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase secrets set GROQ_API_KEY=<the new key>
   npx supabase functions deploy ai-chat --use-api
   ```

   The project ref is the part before `.supabase.co` in the project URL.
   If `link` says the folder is not a Supabase project, run
   `npx supabase init` once and tell me: it adds a config file under
   `supabase/` that should be committed.

3. **Check it answers.** In PowerShell:

   ```
   $k = "<the project's publishable (anon) key>"
   Invoke-RestMethod -Method Post -Uri "https://<your-project-ref>.supabase.co/functions/v1/ai-chat" `
     -Headers @{ apikey = $k; Authorization = "Bearer $k" } -ContentType "application/json" `
     -Body '{"model":"openai/gpt-oss-20b","max_tokens":20,"messages":[{"role":"user","content":"Say OK"}]}'
   ```

   The answer has `choices`, with the model's reply in
   `choices[0].message.content`. An answer with `error.message` says what
   is wrong: for example, a missing `GROQ_API_KEY`.

4. **Revoke the old key.** In the Groq console, delete the key that was in
   `VITE_GROQ_KEY`. It is in every copy of the site built with it, so
   deleting it is the only way to stop others using it. Then delete the
   `VITE_GROQ_KEY` secret in the repository settings (Settings, Secrets and
   variables, Actions).

   Until the new site is pushed, the live site still uses the old key, so
   revoking it turns off the AI features there until the push. The key is
   already public, so revoking it straight after step 3 is the safer order.

## Settings

Set with `npx supabase secrets set NAME=value`. The Supabase docs say
functions read a changed secret immediately, with no redeploy.

| Secret | Needed | What it does |
|---|---|---|
| `GROQ_API_KEY` | yes | The Groq key. Without it every request gets 503. |
| `AI_PER_MINUTE` | no | Requests a minute from one address (default 20). |
| `AI_IP_SALT` | no | Salt for the address hash (default: derived from the key). |

## What limits the cost

- **Groq's own limits on the account.** On the free plan these are daily
  quotas per model. On a paid plan, set the organisation's spend limit in
  the Groq console (Settings, Billing, Limits). This is the real bound.
- **Each request** is capped by the function: 2,000 completion tokens and
  12 messages.
- **One address** gets `AI_PER_MINUTE` requests a minute. This is best
  effort only. The address comes from the `X-Forwarded-For` header, which a
  caller can set, and each running copy of the function counts on its own.
  The address is kept only as a salted hash, for at most one minute.

## Who can call it

Supabase checks each call's `Authorization` header by default
(`verify_jwt = true`). The site sends the project's public key, which the
Supabase docs say passes that check but does not identify a person. So,
as before, anyone with the public key can use the AI features through the
site's limits; what changes is that the Groq key itself is no longer
public. When the site moves to Supabase sign-in, the function can be
changed to require a signed-in user.

## Changing a model

Groq retires models. When one goes, the AI features say so and list the
models the key can still reach. Change the ID in `src/lib/ai-model.js` and
in `supabase/functions/ai-chat/policy.js`, then deploy the function again
(step 2, last line). `npm test` fails if the two lists differ.
