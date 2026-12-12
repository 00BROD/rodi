# Rodi ad line (spec, 2026-12-11)

Brian, 2026-12-11: "add War Room → ad scripts, Ad Studio, Ads Manager, AI video studio into this app" (option 2: build it
fresh here). This file is written from the feature's behavior only. No code, prompt, schema or text comes from the
private rodi-platform repo; this repo is public and AGPL, so every prompt below is public too.

## Problem
A shop owner (or Brian for them) wants a short vertical video ad that sounds like the shop, says nothing untrue, and
gets onto Meta without five tools. Today this app has the pieces (LLM calls, GenMedia renders, Ads Manager) but no line
that joins them, and nothing stops a script from promising things the shop never said.

## The line (one page: Ads → Make an ad)
1. **Brief.** Owner types what the ad is for (service, offer, city). Optional: website text.
2. **War Room.** Two agents take turns on the brief: Chief (writes the plan and scripts) and Val (attacks weak claims,
   vague hooks, anything the brief does not back). 1-3 rounds. The last turn ends with `FINAL PLAN`, a `PRESENTER:` line
   and up to 6 `SCRIPT n:` lines (each a 15-30 s spoken script).
3. **Claim check.** One cheap call lists phrases in the scripts that promise more than the brief says. Shown in amber
   before Approve. Never blocks; the owner decides.
4. **Approve.** Owner/admin picks one script (can edit it), picks a face (a photo they own, consent tick required) and a
   voice. Approving records the OK; nothing renders until step 5.
5. **Render.** Script → voice (TTS) → talking video from the photo + voice (lip-sync model on fal) → captions burned in
   → 9:16 mp4. Price shown before the button.
6. **Review.** Owner plays it, Approve or Redo with a note.
7. **Post.** Approved video goes into Ads Manager as a creative on a new campaign draft, PAUSED (Ads Manager's own
   review + publish flow, unchanged). Nothing goes live from this page.

## Reuse (from the map of this repo)
| Need | Existing piece |
|---|---|
| LLM turns, budget, kill switch, usage log | `app.services.aiRun` (`server/modules/ai-assistant.ts` runAi): per-location `enabled`, monthly $/token limits, `ai_calls` log. New purposes `ad_room` and `ad_claims` in `PURPOSES`. |
| Async work | `app.onTick` + own table with `status/next_run_at/lease_until` (pattern: `genmedia_jobs`, `deal-idle.ts`). |
| TTS + talking video | `app.services.genmedia.create/get/out` (fal + ElevenLabs via Settings → AI providers, BYOK). Files land in `<dataDir>/genmedia`. |
| Meta ad | `publishMeta` / `ads-ops.ts publish` via a campaign draft; media must be an `uploads` row + thumbnail. |

**Not reused: OpenShorts (AI Shorts).** It is a separate service that wants 6 GB RAM and 3 CPUs; the server has
about 3.6 GB free. GenMedia on fal needs no new server.

## Program design
```
server/modules/ad-line.ts            module 'ad-line'
  migrations: ad_rooms, ad_turns, ad_renders
  routes (auth 'location', member area 'campaigns'; writes admin or location admin):
    POST /api/ad-line/rooms            {brief, rounds?}           -> room (status pending)
    GET  /api/ad-line/rooms            list (newest 20)
    GET  /api/ad-line/rooms/:id        room + turns + scripts + claim flags
    POST /api/ad-line/rooms/:id/approve {script, face_upload_id, voice, consent:true} -> render row (queued, unpaid)
    POST /api/ad-line/renders/:id/go   {expect_cents}            -> starts the paid render
    POST /api/ad-line/renders/:id/review {ok:boolean, note?}
    POST /api/ad-line/renders/:id/to-ads                          -> campaign draft id (paused)
  onTick: runRooms() one room per tick; runRenders() advance genmedia steps
server/services/ad-line-prompts.ts   CHIEF, VAL, FINAL_SHAPE, CLAIMS (plain strings, public)
server/services/ad-line-parse.ts     parseScripts(text): {presenter, scripts[]}; parseClaims(text, scripts): string[]
web/src/pages/AdLine.tsx             the one page (brief box, rooms list, room view, render + review)
tests/ad-line.test.ts                fakes aiFetch + genmedia
```

Tables (sqlite, scoped by `location_id`):
- `ad_rooms(id, location_id, brief, rounds, status pending|running|awaiting|approved|failed, error, scripts_json,
  claims_json, created_by, created_at, started_at, finished_at)`
- `ad_turns(id, room_id, n, agent chief|val, text, model, created_at)` UNIQUE(room_id, n), append-only.
- `ad_renders(id, location_id, room_id, script, face_upload_id, voice, consent, status queued|tts|video|captions|review|
  approved|redo|failed, cost_cents, genmedia_ids_json, upload_id, note, created_at)`.

## Guards
- No extra flag: the account's AI assistant switch (Settings → AI) is the kill switch, and its monthly budget caps the
  spend (runAi). A room fails at once when AI is off or over budget; other errors retry 3 times.
- 5 rooms a day per location; 6 LLM calls a room at most (3 rounds × 2) + 1 claim call.
- Renders: 5 a day per location and a daily cents cap across ALL locations (an env setting added with slice 2,
  default $15), counted before fal is paid. A render past 30 min fails and is never resubmitted.
- Consent tick required for any photo of a person; actor never speaks as a customer or a named staff member (no fake
  testimonials, FTC 16 CFR 465): prompt rule + claim check + owner's tick.
- A room stuck `running` over 45 min is failed by the next tick.
- Nothing posts publicly: step 7 makes a PAUSED draft only.

## Keys Brian must add (none are set on the server)
| Key | Where | For |
|---|---|---|
| Anthropic API key | Settings → AI (location) or `PGHL_ANTHROPIC_API_KEY` | War Room + claim check. Pay per use, unlike the old app's subscription login. |
| fal key | Settings → AI providers | voice + talking video (about $0.16 a second of video on the lip-sync model the old app used) |
| ElevenLabs key (optional) | Settings → AI providers | better voices than fal's TTS |
| Meta app id + secret, then connect | Agency → Ads, or `PGHL_META_APP_ID/SECRET` | step 7 |

## Slices (each ships alone, tests green, browser checked desktop + phone)
1. Brief → War Room → scripts + claim check on one page. (No money beyond LLM calls.) BUILT 2026-12-11:
   `server/modules/ad-line.ts`, `server/services/ad-line.ts`, `web/src/pages/AdLine.tsx` (menu: Make an ad),
   `tests/ad-line.test.ts`. One model call per tick; `/api/ad-line/*` is in the Campaigns permission area.
2. Approve → render (TTS + talking video + captions) → review.
3. Approved video → uploads row + thumbnail → Ads Manager draft, paused.

## Not sure yet (decide before slice 2)
- Which fal lip-sync model GenMedia can drive with image + audio refs as-is; prove with one real render first.
- Captions: fal has subtitle models, or ffmpeg in the image. Pick the one proven on prod with one real render.
- Model: whatever the account's AI settings pick (runAi has no per-call model). About 10-25 cents a room on Sonnet;
  check after the first 5.
