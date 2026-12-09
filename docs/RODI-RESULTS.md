# Results: the guarantee view

Status: spec approved 2026-12-09. Slices 1–3 built: agency board + Monday draft (Agency → Clients); ring, funnel, captured-jobs list; the receptionist speaks English
(default), Spanish or German by voice and saves vehicle and problem; callback check.

**Problem.** The shop pays each month for one promise: missed calls become captured jobs. Today the fork logs calls but
nowhere shows the owner "you missed X, we caught Y, Z of the N we promised, D days left". Without that page, the
guarantee is a sentence; with it, the renewal sells itself every Monday.

## What the owner sees (one screen, phone first)
1. **Guarantee ring:** "7 of 10 captured jobs · 12 days left" (from go-live date + 30 days). Green once met.
2. **Funnel, this period:** missed calls → answered by the receptionist → captured job → called back same business day.
3. **Captured jobs list:** time, name, phone, vehicle, problem, source number, called back? (yes / late / not yet, red).
4. **Dollars:** captured jobs × the shop's average ticket (shown only if the ticket is set; labeled "estimate").
5. **Monday summary:** a ready-to-send text draft of last week. Drafted only; a person sends it, in business hours.

## Counting rules (the contract; tests pin each one)
| Rule | Why |
|---|---|
| A **captured job** = an inbound call the shop did not answer, picked up by the receptionist, with name, phone, vehicle and problem saved | That is what the guarantee promises, not closed sales |
| Only calls **on or after go-live** count; trial-week calls never do | Clock starts the day the shop pays |
| Deals or contacts **added by hand never count** | Nobody can pad the number |
| Same caller twice in 24h = **one** job | No double counting |
| **Called back** = an outbound call or text to that contact the same business day | The shop's half of the deal |
| Late or missing callbacks are **flagged, never auto-voiding** | A person decides that call, with the owner |
| Target and go-live date are set by the agency, per client; the owner sees them read-only | Target comes from the audit |

## Build (one module, no new dependency)
```
server/modules/results.ts      // registered in server/modules/index.ts
  GET   /api/results                              -> { window, target, go_live, days_left, met, funnel, jobs[], dollars_cents }
  PATCH /api/agency/locations/:id/results (admin) -> { target, go_live, avg_ticket_cents }   (owner gets 403)
  GET   /api/agency/results (admin)               -> every client's ring, at-risk first (most jobs needed per day left)
  GET   /api/agency/locations/:id/results/summary (admin) -> { text }   Monday draft, never sends
server/services/results.ts     // pure: computeResults(rows, settings, tz, now)
web/src/pages/Results.tsx      // nav "Results"; client login area "results"
```
Reads existing tables (`calls`, `voice_ai_sessions`, `contacts`). One settings key on the location (`settings.results`), no new
table. The generic `PATCH /api/location` drops `results`, like branding, so only the agency route can set the terms.

**Tests** (`tests/results.test.ts`): trial call before go-live not counted · hand-added contact not counted · repeat
caller counted once · missing vehicle or problem = not captured · callback next day = "late" · ring math (7/10, days
left, met) · Monday text exact (no prices, no links) · owner cannot change the target, see the board or the draft.

## Slices
1. **Thin end-to-end:** ring + funnel from missed calls and receptionist sessions, page live for one test client.
2. **Captured-job fields:** the receptionist saves vehicle and problem as contact fields (today it saves a free-text
   message; this is the one real gap), plus the callback check.
3. **Monday summary + agency Clients list** showing every client's ring.

## Known limits
- One language per number: the voice picks English or Spanish. A caller switching language mid-call is not followed yet
  (Twilio speech recognition listens for one language per turn).
- Business day = Mon–Fri, due by midnight; after 5 pm or on a weekend, the next business day. No holidays, no opening
  hours yet.
- The "own voice" live stream path (Settings → Voice) keeps its own language setting.
