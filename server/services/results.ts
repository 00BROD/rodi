/**
 * The guarantee view (docs/RODI-RESULTS.md): missed calls → caught by the receptionist → captured jobs, counted inside the
 * client's guarantee window. Pure, so every counting rule is pinned by tests/results.test.ts.
 */
import { addDaysYmd, ymdInTz, zonedToUtc } from '../core/time.js';

export interface ResultsSettings {
  /** Captured jobs promised in the window; set by the agency only. */
  target?: number;
  /** YYYY-MM-DD the client went live (paid). The window is 30 days from this day, in the client's time zone. */
  go_live?: string;
  avg_ticket_cents?: number;
}

/** One inbound call, with the receptionist session and contact if there was one. */
export interface CallRow {
  id: string;
  from_number: string;
  status: string;
  answered: number;
  started_at: string;
  session_id: string | null;
  contact_id: string | null;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  message: string | null;
  summary: string | null;
}

export interface Job {
  call_id: string;
  at: string;
  name: string;
  phone: string;
  what: string;
}

export interface Results {
  window: { from: string; to: string };
  target: number | null;
  go_live: string | null;
  days_left: number | null;
  met: boolean;
  funnel: { missed: number; caught: number; captured: number };
  jobs: Job[];
  dollars_cents: number | null;
}

const DAY = 86_400_000;
const NOT_ANSWERED = new Set(['missed', 'no-answer', 'busy', 'voicemail', 'canceled']);

/** The window the counts cover: the 30 guarantee days from go-live, or the last 30 days before go-live is set. */
export function resultsWindow(s: ResultsSettings, tz: string, now: Date): { from: Date; to: Date } {
  if (s.go_live && /^\d{4}-\d{2}-\d{2}$/.test(s.go_live))
    return {
      from: zonedToUtc(s.go_live, '00:00', tz),
      to: zonedToUtc(addDaysYmd(s.go_live, 30), '00:00', tz),
    };
  return {
    from: zonedToUtc(addDaysYmd(ymdInTz(now, tz), -29), '00:00', tz),
    to: zonedToUtc(addDaysYmd(ymdInTz(now, tz), 1), '00:00', tz),
  };
}

/** Rows must already be limited to inbound calls of this client; anything outside the window is ignored here too. */
export function computeResults(rows: CallRow[], s: ResultsSettings, tz: string, now: Date): Results {
  const { from, to } = resultsWindow(s, tz, now);
  // Only calls inside the window: trial-week calls before go-live never count. Hand-added contacts never appear here at all,
  // because everything is counted from calls.
  const inWindow = rows
    .filter((r) => Date.parse(r.started_at) >= +from && Date.parse(r.started_at) < +to)
    .sort((a, b) => a.started_at.localeCompare(b.started_at));
  const missed = inWindow.filter((r) => r.session_id || (!r.answered && NOT_ANSWERED.has(r.status)));
  const caught = missed.filter((r) => r.session_id);
  const lastJobAt = new Map<string, number>();
  const jobs: Job[] = [];
  for (const r of caught) {
    const name = [r.first_name, r.last_name].filter(Boolean).join(' ').trim();
    const what = (r.message || r.summary || '').trim();
    // ponytail: "captured" = name + phone + what they need; slice 2 replaces `what` with separate vehicle and problem fields.
    if (!r.contact_id || !name || !r.phone || !what) continue;
    const at = Date.parse(r.started_at);
    const key = r.phone || r.from_number;
    if (at - (lastJobAt.get(key) ?? -Infinity) < DAY) continue; // the same caller twice in 24h is one job
    lastJobAt.set(key, at);
    jobs.push({
      call_id: r.id,
      at: r.started_at,
      name,
      phone: r.phone,
      what: what.slice(0, 300),
    });
  }
  const target = s.target && s.target > 0 ? Math.floor(s.target) : null;
  const goLive = s.go_live && /^\d{4}-\d{2}-\d{2}$/.test(s.go_live) ? s.go_live : null;
  return {
    window: { from: from.toISOString(), to: to.toISOString() },
    target,
    go_live: goLive,
    days_left: goLive ? Math.max(0, Math.ceil((+to - +now) / DAY)) : null,
    met: target !== null && jobs.length >= target,
    funnel: {
      missed: missed.length,
      caught: caught.length,
      captured: jobs.length,
    },
    jobs: jobs.reverse(),
    dollars_cents: s.avg_ticket_cents && s.avg_ticket_cents > 0 ? jobs.length * Math.round(s.avg_ticket_cents) : null,
  };
}
