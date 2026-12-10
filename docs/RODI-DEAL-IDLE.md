# Rodi: "Deal idle" workflow trigger

New in Rodi (Leadmaxxing has no equivalent). Catches deals that went quiet so a follow-up happens without anyone watching
the board. Code: `server/modules/deal-idle.ts`. Test: `tests/rodi-deal-idle.test.ts`.

## Behavior
- Trigger type `opportunity.idle`, label "Deal idle". Config per workflow:
  - `days` (1-90, default 7): days without a touch.
  - `pipeline_id`, `stage_id` (optional): only deals there.
- A deal is idle when it is `open` and its last touch is at least `days` old.
- **Touch** = the later of `stage_changed_at` and `updated_at` (a stage move or any edit of the deal). Calls and texts to the
  contact do not count (Brian 2026-12-09: design accepted as is; revisit if deals fire while a shop is being worked by phone).
- Fires **once per idle stretch**: `deal_idle_fires` is keyed by workflow, deal and last-touch time. A touch starts a new stretch,
  so the same deal can fire again after it goes quiet again. Re-entry is always allowed for this trigger.
- The workflow runs for the deal's contact. Event data: `opportunity_id`, `idle_days`, `pipeline_id`, `stage_id`.
- **Backlog guard:** a deal already idle before the workflow went live (or was last saved) never fires. Switching the trigger
  on over an old pipeline releases nothing; such a deal fires after its next touch and quiet stretch.
- **Business hours:** nothing starts outside Mon-Sat 9:00-17:00 in the shop's time zone; a due deal waits for the next open hour.
- Checked hourly on the app tick (up to an hour late; idle is measured in days). Each fire logs a JSON line `event: deal_idle`.
- Won, lost and abandoned deals never fire.

## Typical workflow
Trigger "Deal idle", days 5, stage Sales / Owner reached → Create task "Call {{contact.name}} again" due today.

## Not built
- Counting calls/texts as touches. Add if a deal fires while it is being worked by phone.
- A deal-level "snooze". Moving the stage or editing the deal already resets the clock.
