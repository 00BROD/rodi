# Ad numbers: one tracking number per ad campaign

Status: spec approved 2026-12-09, built (Ads Manager → campaign list, column *Call number*).

**Problem.** A shop runs two ads. Calls come in. Nobody can say which ad made the phone ring, so the good ad can't get
more budget and the bad one can't be cut. The fork already has tracking numbers (each stamps its source on every call)
and an Ads Manager, but nothing connects a number to a campaign.

**What exists:** tracking numbers with source / medium / campaign labels (`phone_numbers`), calls stamped with them
(`calls.tracking_number_id`, `attr_*`), Ads Manager campaigns (`ads_campaigns`). No ad carries a phone number today:
no Meta "Call now" button, no Google call asset.

## Behavior
1. **Link:** in Ads Manager, a campaign gets a **Tracking number** field: pick a free tracking number, or "assign one"
   (takes the first free tracking number of the client). The number's labels become source = platform, medium = paid,
   campaign = the campaign's name. One number serves one campaign at a time.
2. **Use it:** the agency puts that number in the ad (text, image, landing page). Shown with a copy button.
3. **Count:** each campaign shows **calls** (all, missed, captured jobs from Results) since the link was made.
4. **Release:** unlinking, or deleting the campaign (drafts; published campaigns are paused, not deleted, here), frees its
   number, which then **rests 30 days** before it can be linked again, so late callers from the old ad are not credited
   to a new one. The number keeps the old campaign's labels during the rest, so those calls still log under the old ad.
5. **Buying:** if no free number exists, the field says so and links to buying one (with its monthly-charge confirmation).
   It never buys on its own.

| Rule | Why |
|---|---|
| One campaign per number, one number per campaign | Clean attribution |
| 30-day rest after release | No credit to the wrong ad |
| Calls counted from the link date | Older calls belonged to something else |
| Never buys a number automatically | Every charge is a person's decision |

## Build (no new dependency, no platform API changes)
```
server/modules/ad-numbers.ts   PUT/DELETE /api/ads/campaigns/:id/number (area campaigns)
                               GET /api/ads/campaign-numbers -> { campaigns: [number, calls, missed, captured], free }
                               a deleted campaign's number is released on the next read
phone_numbers: + ad_campaign_id (unique), linked_at, rest_until   (migration ad-numbers/001-link)
web/src/pages/AdNumbers.tsx    Ads Manager column: number (click to copy), calls since link, assign / unlink
tests/ad-numbers.test.ts: link labels the number · busy or main number refused · nothing bought · calls counted only
  since the link · unlink rests 30 days with old labels · deleted draft releases · campaigns area required
```

## Not in this slice
- Putting the number into the ad automatically (Meta "Call now" CTA, Google call asset). That needs platform API work;
  worth it once a client actually runs call ads.
