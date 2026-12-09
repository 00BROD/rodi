/**
 * The guarantee view (docs/RODI-RESULTS.md): missed calls → caught by the receptionist → captured jobs, counted inside the
 * client's guarantee window. Pure, so every counting rule is pinned by tests/results.test.ts.
 */
import { addDaysYmd, hmInTz, weekdayKey, ymdInTz, zonedToUtc } from '../core/time.js';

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
  vehicle: string | null;
  problem: string | null;
}

/** The shop reaching out to a caller: an outbound call, or a text a person sent (automatic texts never count). */
export interface Outreach {
  contact_id: string | null;
  phone: string;
  at: string;
}

/** on_time = reached out the same business day; waiting = not yet, still in time; overdue = not yet, too late. */
export type Callback = 'on_time' | 'late' | 'waiting' | 'overdue';

export interface Job {
  call_id: string;
  at: string;
  name: string;
  phone: string;
  vehicle: string;
  problem: string;
  callback: Callback;
  called_back_at: string | null;
}

export interface Results {
  window: { from: string; to: string };
  target: number | null;
  go_live: string | null;
  days_left: number | null;
  met: boolean;
  funnel: { missed: number; caught: number; captured: number; called_back: number };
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

/**
 * When a callback for a job is due: the end of the business day it came in on, or of the next business day if it came in
 * after 5 pm or on a weekend. ponytail: Mon–Fri, 5 pm, no holidays; read the shop's opening hours when that matters.
 */
export function callbackDue(at: Date, tz: string): Date {
  let day = ymdInTz(at, tz);
  const weekend = (d: string) => ['sat', 'sun'].includes(weekdayKey(d));
  if (weekend(day) || hmInTz(at, tz) >= '17:00')
    do day = addDaysYmd(day, 1);
    while (weekend(day));
  return zonedToUtc(addDaysYmd(day, 1), '00:00', tz);
}

const digits = (p: string) => p.replace(/\D/g, '').slice(-10);

/** Rows must already be limited to inbound calls of this client; anything outside the window is ignored here too. */
export function computeResults(rows: CallRow[], s: ResultsSettings, tz: string, now: Date, outreach: Outreach[] = [], window?: { from: Date; to: Date }): Results {
  const { from, to } = window ?? resultsWindow(s, tz, now);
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
    const vehicle = (r.vehicle ?? '').trim();
    const problem = (r.problem ?? '').trim();
    // A captured job is what the guarantee promises: name, phone, vehicle and problem.
    if (!r.contact_id || !name || !r.phone || !vehicle || !problem) continue;
    const at = Date.parse(r.started_at);
    const key = r.phone || r.from_number;
    if (at - (lastJobAt.get(key) ?? -Infinity) < DAY) continue; // the same caller twice in 24h is one job
    lastJobAt.set(key, at);
    const first = outreach
      .filter((o) => Date.parse(o.at) > at && (o.contact_id === r.contact_id || (!!o.phone && digits(o.phone) === digits(r.phone!))))
      .sort((a, b) => a.at.localeCompare(b.at))[0];
    const due = +callbackDue(new Date(at), tz);
    const callback: Callback = first ? (Date.parse(first.at) < due ? 'on_time' : 'late') : +now < due ? 'waiting' : 'overdue';
    jobs.push({
      call_id: r.id,
      at: r.started_at,
      name,
      phone: r.phone,
      vehicle: vehicle.slice(0, 120),
      problem: problem.slice(0, 300),
      callback,
      called_back_at: first?.at ?? null,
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
      called_back: jobs.filter((j) => j.callback === 'on_time').length,
    },
    jobs: jobs.reverse(),
    dollars_cents: s.avg_ticket_cents && s.avg_ticket_cents > 0 ? jobs.length * Math.round(s.avg_ticket_cents) : null,
  };
}

/** The last seven full days before `now` (local midnights), for the Monday summary. */
export function lastWeek(tz: string, now: Date): { from: Date; to: Date } {
  const today = ymdInTz(now, tz);
  return { from: zonedToUtc(addDaysYmd(today, -7), '00:00', tz), to: zonedToUtc(today, '00:00', tz) };
}

/**
 * The Monday text to the owner: last week's numbers and where the promise stands. A draft only – a person sends it, in
 * business hours. Plain text for SMS: no links, no prices.
 */
export function mondaySummary(shop: string, week: Results, guarantee: Results, tz: string): string {
  const day = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short', day: 'numeric' }).format(new Date(iso));
  const f = week.funnel;
  const lines = [
    `${shop}: your week (${day(week.window.from)} to ${day(new Date(Date.parse(week.window.to) - 1).toISOString())})`,
    `Missed calls: ${f.missed}. Answered for you: ${f.caught}.`,
    `Captured jobs: ${f.captured}. Called back same day: ${f.called_back} of ${f.captured}.`,
  ];
  if (guarantee.target !== null)
    lines.push(
      guarantee.met
        ? `Your 30 days: ${guarantee.funnel.captured} of ${guarantee.target} jobs. Promise met.`
        : `Your 30 days: ${guarantee.funnel.captured} of ${guarantee.target} jobs, ${guarantee.days_left} ${guarantee.days_left === 1 ? 'day' : 'days'} left.`,
    );
  const open = guarantee.jobs.filter((j) => j.callback === 'overdue');
  if (open.length) lines.push(`Still waiting for a call back: ${open.slice(0, 5).map((j) => `${j.name} (${j.vehicle})`).join(', ')}${open.length > 5 ? ` and ${open.length - 5} more` : ''}.`);
  return lines.join('\n');
}
