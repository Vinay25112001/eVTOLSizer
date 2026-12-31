# Staging: a copy of the site to try changes on

The live site, **evtolsizer.live**, is built from `main` and published by
GitHub Pages (`DEPLOY.md`). Staging is a second copy, built from the branch
named `staging` on Cloudflare Pages, with its own Supabase project, so a
change can be tried on a real address without touching the live site or its
data. Nothing here changes how production is built or published.

## How a change travels

1. **Feature branch.** Work on a branch, for example `feature/winglet-link`.
   Push it and open a pull request into `staging`. `verify.yml` runs every gate
   on the pull request. Cloudflare also builds the branch as a preview with
   its own address; preview deployments carry `X-Robots-Tag: noindex` by
   default, so search engines leave them alone.
2. **Staging.** Merge the pull request. `verify.yml` runs the gates again on
   the push to `staging`, and Cloudflare builds `npm run build:staging` and
   publishes it as the staging site. Every page shows a **STAGING** badge with
   the commit it was built from (`src/ui/StageBadge.jsx`).
3. **Production.** When staging looks right, open a pull request from
   `staging` into `main` and merge it. `deploy.yml` runs every gate, builds
   `npm run build` and publishes evtolsizer.live. The badge does not appear.
4. **Release** (when you want a version number): `DEPLOY.md`, "Cutting a
   release".

Cloudflare does not run the gates; its free builds stop after 20 minutes,
and `npm test` takes longer. The gates run on GitHub, which is why step 5
below makes the GitHub check required before anything is merged.

## Keeping staging out of search results

`public/_headers` is copied into the build. Cloudflare Pages reads it and
adds `X-Robots-Tag: noindex` to every page served from the project's
`pages.dev` addresses and from `staging.evtolsizer.live`. None of its rules
names evtolsizer.live itself or `www`, so the live site stays indexed
whatever host reads the file. `validation/dev-docs.mjs` checks both.

## Setting it up

These steps are yours: each creates an account, changes a setting or
publishes something. Names in Cloudflare's dashboard may differ slightly
from the ones here.

1. **A Supabase project for staging.** Create a second project, so test
   sign-ups and saved designs never mix with the live ones. Apply the same
   policies as the live project (`supabase/rls-policies.sql`, after reading
   it). Note its URL and publishable key. If staging should have the AI
   features, deploy the `ai-chat` function into it as well
   (`docs/AI-PROXY.md`), with its own Groq key.
2. **The `staging` branch.** Create it from `main` and push it to GitHub.
3. **The Cloudflare Pages project.** Create a Pages project connected to the
   GitHub repository, with:
   - production branch: `staging` (changeable later under Settings > Build >
     Branch control);
   - build command: `npm run build:staging`;
   - build output directory: `dist`;
   - variables (Settings > Variables and Secrets): `NODE_VERSION` = `24`,
     `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` from step 1, and any other
     name in `.env.example` that staging needs. A change takes effect on the
     next deployment. Whether Cloudflare can hold different values for
     previews and for the production branch was not confirmed on its pages,
     so treat every build of this project as staging.
4. **The address.** Either use the project's own `<project>.pages.dev`
   address, or give it `staging.evtolsizer.live`, in this order:
   1. In the Pages project, Custom domains: set up `staging.evtolsizer.live`.
   2. Then, at the company that holds evtolsizer.live's DNS, add a CNAME
      record: name `staging`, target `<project>.pages.dev`.

   Adding the CNAME before step 4.1 makes the address fail to resolve
   (Cloudflare shows error 522). The address serves nothing until the
   first staging build has been published.
5. **Required checks.** In the GitHub repository's settings, protect `main`
   and `staging`: require a pull request and the check named
   "npm test (all verification harnesses)" before merging.

## Checking it

- The staging site shows the STAGING badge and a commit; the live site does
  not.
- The header is there:

  ```powershell
  (Invoke-WebRequest https://staging.evtolsizer.live -Method Head).Headers["X-Robots-Tag"]
  ```

  prints `noindex`.
- A design saved on staging appears in the staging Supabase project, not the
  live one.
