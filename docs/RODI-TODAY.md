# Today: the owner's phone page

Status: spec approved 2026-12-09, built (nav *Today*, first item; needs the `results` area).

**Problem.** The guarantee has one condition on the shop's side: every captured lead is called back the same business
day. Today that information sits on the Results page among numbers. The owner opens the app between jobs, on a phone,
for ten seconds. That screen has to say what to do now, in order, with one tap each.

## What the owner sees (one column, phone first, top to bottom)
1. **Call back now:** captured jobs not called back yet, overdue first (red), then due today. Name, vehicle, problem,
   how long ago; tap the number to call. This is the guarantee's half the shop controls.
2. **New replies:** unread customer conversations (latest 5), tap to open.
3. **Waiting for your OK:** pending ad changes and social posts sent for approval, tap to review. Approving here never
   spends or posts by itself beyond what that approval already does today.
4. **So far:** captured jobs today, and progress toward the promise ("7 of 10 jobs, 12 days left", a bar).
Empty sections are hidden; with nothing to do it says so ("All caught up").

| Rule | Why |
|---|---|
| Uses only existing APIs (`/api/results`, `/api/conversations?filter=unread`, `/api/ads/approvals`, `/api/social-approvals`) | No new server surface, no new data |
| A section the login has no area for is left out, never an error | Client logins get only some areas |
| Overdue callbacks first | They decide the guarantee |

## Build
```
web/src/pages/today-model.ts   pure: todayModel(results, unread, adApprovals, postApprovals, now) -> sections
web/src/pages/Today.tsx        the page; nav "Today" first; client logins with the "results" area see it
tests/today-model.test.ts      overdue before due · called-back jobs never listed · empty sections dropped ·
                               missing areas (null) dropped · "all caught up" only when everything is empty
```

## Not in this slice
- Taps open the section's page (Conversations, Ads, Social), not the single item.
- Push notifications for a new captured job (the fork has web push; wire it once a client asks).
- Making Today the landing page for client logins (one line once the page is proven).
