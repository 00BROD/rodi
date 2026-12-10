# Rodi: internal sales tools (dialer)

Behavior target: the Leadmaxxing call flow (next lead, one tap outcome, the lead moves). Rebuilt from behavior on the
existing power dialer (`server/modules/dialer.ts`, `server/services/dialer.ts`, `web/src/pages/CallsDialer.tsx`).
No rodi-platform code.

## Already covered by the dialer (no change)
- Next lead: smart list, tags or picked contacts; skips DND, missing consent, outside calling hours and holidays, attempt cap.
- Outcome: retry kinds come back later and count an attempt; callback becomes a task; "Do not call" revokes phone consent.
- Locks: an entry worked by one person is not offered to another; abandoned locks free after they run out.
- Stats: `/api/dialer/stats` gives calls, answered, talk time and counts per outcome.
- Every outcome emits `dialer.disposition` (workflow trigger) with `disposition`, `positive`, `kind`.

## Slice 1 (this change)
1. Default outcomes in English, the Leadmaxxing set in call order. Upstream keys the code relies on stay
   (`voicemail_drop` is set by the one-click voicemail drop; `busy` kept):
   | key | label | kind | positive | dnd |
   |---|---|---|---|---|
   | no_answer | No answer | retry | no | no |
   | busy | Busy | retry | no | no |
   | voicemail | Voicemail, no message | retry | no | no |
   | voicemail_drop | Left voicemail | retry | no | no |
   | gatekeeper | Not the owner | retry | no | no |
   | callback | Call back | callback | no | no |
   | booked | Audit booked (tag `audit-booked`) | final | yes | no |
   | not_interested | Not interested | final | no | no |
   | wrong_number | Bad number (tag `bad-number`) | final | no | no |
   | do_not_call | Do not call | final | no | yes |
   Accounts that already saved their own outcomes keep them. Retry kinds use an attempt (default max 3, settings).
2. Dialer screen in English: `CallsDialer.tsx`, the Calls page head and tabs, the dialer tour steps, and the reasons the
   server returns while dialing (calling window, verdicts, next-lead states). Thrown errors were already translated by
   `server/i18n/errors-en.ts`; settings validation and the workflow catalog text stay German for now.
3. Demo brand defaults to "Rodi" (was the upstream name).
4. Pipeline moves are a workflow, not code. Proven end to end in `tests/rodi-sales.test.ts` (Not the owner leaves the deal,
   Audit booked moves it and creates the task). Recipe (set up once per agency account):
   - Trigger "Dialer outcome", filter `event.disposition`:
     - `booked` → Move opportunity to Sales / Audit booked; Create task "Results call: {{contact.name}}", due 1 day.
     - `callback` → Move opportunity to Sales / Owner reached.
     - `not_interested` → Move opportunity to Sales / Lost.

## Not built (and when)
- Campaign share (70/30 across lists): the `crm` CLI splits today. Add when dialing moves into this app.
- Why-lost chips (opener, mechanism, proof, next yes): note field for now. Add when 20+ losses need sorting.
- Pre-call brief per lead: contact notes cover it.
