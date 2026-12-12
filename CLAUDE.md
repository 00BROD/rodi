# Rodi fork of HyperLevel: working rules

This repository is a fork of HyperLevel (AGPL-3.0-only), shipped to clients as Rodi. Treat it as public: whatever is
committed here will be published.

## License
- AGPL-3.0 §13: every user reaching the app over a network must be offered the running source. `SOURCE_URL` (+ `GIT_COMMIT`)
  drive the Source link (`server/modules/source-link.ts`, `web/src/demo.tsx`). Never ship a deploy without `SOURCE_URL`.
- Keep LICENSE, NOTICE and upstream attribution. Rebrand display text only.
- Never copy code from rodi-platform (the separate, closed Leadmaxxing app) into this repo. Leadmaxxing features are rebuilt
  here from their behavior, on this codebase's own module API (`server/core/app.ts` `Module`, `server/modules/index.ts`).

## Commit hygiene
- No secrets, `.env*`, client data or `demo-data/` (ignored). Scan the diff for keys, emails, phones and local paths before
  every commit.
- Before calling a module "done": it is registered in `server/modules/index.ts`, both typechecks are clean
  (`npx tsc -p tsconfig.server.json --noEmit`, same for `tsconfig.web.json`) and it has a test that fails without it.
  (2026-12-09: a "LeadMax module" was committed that was never registered and targeted APIs that do not exist.)

## Product rules
- Defaults: brand "Rodi", language English. Client-facing text never says HyperLevel: `t()` strings are swapped at the
  translation layer, JSX text outside `t()` uses `productName()` (`web/src/i18n/index.ts`).
- Reviews: never gate (every reviewer is offered the public profile) and never pick who gets asked by sentiment. Google
  policy and FTC 16 CFR 465. Tests: `tests/api.test.ts` (reputation), `tests/jarvis-bizdev.test.ts` (sentiment).
- Consent: a consent box blocks a submit only when it is required.
- When behavior changes, grep the UI, tour (`web/src/tour/`) and docs for copy that still promises the old behavior,
  then `npm run docs:gen`. (2026-12-09: review gating was removed but the page and tour still promised it.)
- Results (guarantee view): counted from calls only; terms (target, go-live) are agency-only. Spec: docs/RODI-RESULTS.md.
- Ad numbers: one tracking number per campaign, a released number rests 30 days, never buys a number. Spec: docs/RODI-AD-NUMBERS.md.
- Today (owner phone page): reads existing routes only; a section the login may not read is dropped, never an error.
  Spec: docs/RODI-TODAY.md.
- Sales dialer (docs/RODI-SALES.md): English outcomes in `DEFAULT_DISPOSITIONS`; never rename `voicemail_drop` (the drop
  route sets it). Pipeline moves on an outcome are a workflow (trigger Dialer outcome → Move opportunity), never code.
  Dialer `reason` texts are returned in plain JSON, so `errors-en.ts` does not translate them: write them in English.
- Deal idle (docs/RODI-DEAL-IDLE.md): trigger `opportunity.idle`, once per idle stretch keyed by last touch. A trigger's SQL
  must name its type as a literal (`'$.type') = 'x'`), or `wfx-empty-config.test.ts` reports it as having no source.
- Anything a workflow trigger starts on a schedule needs a backlog guard (an item already due before the workflow went live
  never fires) and a business-hours gate (Mon-Sat 9-17 shop time), because a step may text a shop. Brian's hard rule: no
  outreach outside business hours. (2026-12-09: deal idle shipped without both; caught on review, see openHour.)
- A new menu entry in `web/src/main.tsx` also needs: `DEPT_OF_ROUTE` (theme/depts.ts), `MODULE_IDS` or `ALWAYS_VISIBLE`
  (server/services/appearance-model.ts) and its icon in `theme/packs/solid.ts`; `tests/theme.test.ts` checks all three.
  A new `docs/*.md` page needs a link in README.md and docs/README.md (`tests/docs.test.ts`). (2026-12-09: Today/Results
  and RODI-SALES.md shipped unregistered; "pre-existing" failures were ours.)
- A new workflow trigger must be opened in the editor once: `web/src/pages/Workflows.tsx` adds generic fields by type prefix
  (e.g. Pipeline for every `opportunity.*`), which can duplicate the trigger's own fields. (2026-12-09: Deal idle showed
  Pipeline twice.)
- New pages for these features are English only (no catalog namespace) until a German-speaking client needs one.

## Where things stand (2026-12-09)
- Repo PUBLIC since 2026-12-09 (Brian's call): https://github.com/00BROD/rodi, default branch `rodi/funnel-migration-v2`.
  Full-history gitleaks scan before the flip: 0 findings in Rodi commits (141 upstream test fakes / false positives).
  Old commits carry Brian's Gmail; this checkout commits as the GitHub no-reply address (local git config). `launch.sh`
  sets SOURCE_URL + GIT_COMMIT: push before launching so the linked commit exists.
- Branch `rodi/funnel-migration-v2`. Leadmaxxing gaps done: Results (3 slices, incl. EN/ES phone
  agent and the agency board + Monday text), ad numbers, Today, review gating removed.
- None of the new screens (Results, agency board, ad numbers column, Today) has been opened in a browser yet: do that
  first, desktop and phone width.
- Before client #1: one real test call in English and one in Spanish.
- 2026-12-09 eve: sales dialer slice 1 and deal idle done. demo.test "Rösterei Hafenbohne won >= 2 in 30 days" fails on
  clean HEAD too (upstream seed depends on today's date; demo only, left alone).
- Parked until a client needs it: number into the ad automatically (Meta/Google APIs), push alert for a new lead,
  Today as landing page, Ad Studio.
- War Room link: `WAR_ROOM_URL` (https only, `server/version.ts` warRoomHref) → admin-only `GET /api/war-room` → admin-only
  sidebar item, new tab; test `tests/war-room-link.test.ts`. Prod points it at platform.rodiscales.com (the private app).
- 2026-12-11 (Brian, option 2): the ad line (brief → two-agent room → scripts → talking video → Ads Manager draft) is being
  rebuilt HERE from behavior, written fresh: spec docs/RODI-AD-LINE.md. Its prompts are public. Still never copy code,
  prompts or schema from rodi-platform.
- 2026-12-11: app.rodiscales.com serves this app (container `rodi-crm` on rodi-core, ~/rodi-crm). The old app moved to
  platform.rodiscales.com. Default assistant name is now English ("Assistant", 475ea99).

- Sales demo (2026-12-10): `scripts/rodi-demo-seed.ts --data-dir ~/hyperlevel-demo` seeds one fictional US auto shop (3 ad
  campaigns x 30 days, leads, won jobs) into its OWN folder, never `~/hyperlevel-data`. Run it on port 4701. UI money now
  defaults to USD (`web/src/api.ts` money/amount/euro, `fmtMoney`); some pages still hard-code 'EUR' for records without a
  currency. The seed also writes paid invoices (revenue, ROAS), missed calls + receptionist sessions + callbacks (Results
  29/30, Today, agency Guarantees) and the user's `lang: 'en'` (the server defaults to German when a user has no
  language; the default assistant NAME is English since 475ea99). Ads, Attribution, Video and AI Studio pages
  translated to English 2026-12-10 and checked in a browser (8 pages, 0 German lines). The seed prints its random
  password once: redirect it to a chmod 600 file outside the repo (current demo: ~/hyperlevel-demo-1210, login in
  ~/hyperlevel-demo-1210.login.txt).
- A new permission area (`server/core/permissions.ts`) needs its English line in `server/i18n/errors-en.ts`, and a new
  `/api/<x>` route family needs a mention in docs (`tests/i18n-server-errors.test.ts`, `tests/docs.test.ts`).
  (2026-12-10: Results area and /api/war-room shipped without both.)

## Formatting
- The repo has no formatter config and upstream code is not uniformly formatted. Never run prettier on an upstream file
  (it reflows hundreds of untouched lines and buries the real diff). Match the surrounding style by hand; new files only:
  `npx prettier --single-quote --print-width 160 --trailing-comma all`. (2026-12-09: voice-ai.ts went from ~40 to 228
  changed lines; recovered with `git merge-file` against a formatted base.)

## Tests
- Clean upstream already fails about 25 tests on the Mac (environment). Compare failures against a clean `main` worktree
  before blaming a change; rerun timeouts alone (the suite is load-sensitive).
