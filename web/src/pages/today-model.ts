// Today page model (docs/RODI-TODAY.md): pure, so the ordering rules are tested without a browser.
// `null` input = the login has no area for that section: the section is dropped, never an error.

export interface Job {
  call_id: string;
  at: string;
  name: string;
  phone: string;
  vehicle: string;
  problem: string;
  callback: 'on_time' | 'late' | 'waiting' | 'overdue';
}
export interface Guarantee {
  target: number | null;
  days_left: number | null;
  met: boolean;
  jobs: Job[];
}
export interface Unread {
  id: string;
  first_name?: string;
  last_name?: string;
  phone?: string;
  last_message: string;
  last_message_at: string;
}
export interface Approval {
  id: string;
  summary?: string;
  content?: string;
  link_title?: string;
}

export interface TodayModel {
  callBack: (Job & { overdue: boolean })[];
  replies: Unread[];
  approvals: { id: string; kind: 'ad' | 'post'; text: string }[];
  soFar: { today: number; total: number; target: number | null; days_left: number | null; met: boolean } | null;
  caughtUp: boolean;
}

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

export function todayModel(results: Guarantee | null, unread: Unread[] | null, ads: Approval[] | null, posts: Approval[] | null, now = new Date()): TodayModel {
  const jobs = results?.jobs ?? [];
  // Oldest first. That is also overdue first: a due time only moves later with the call time (results.ts callbackDue).
  const callBack = jobs
    .filter((j) => j.callback === 'overdue' || j.callback === 'waiting')
    .map((j) => ({ ...j, overdue: j.callback === 'overdue' }))
    .sort((a, b) => a.at.localeCompare(b.at));
  const replies = (unread ?? []).slice(0, 5);
  const approvals = [
    ...(ads ?? []).map((a) => ({ id: a.id, kind: 'ad' as const, text: a.summary || 'Ad change' })),
    ...(posts ?? []).map((p) => ({ id: p.id, kind: 'post' as const, text: p.link_title || (p.content ?? '').slice(0, 80) || 'Social post' })),
  ];
  const soFar = results
    ? {
        today: jobs.filter((j) => sameDay(new Date(j.at), now)).length,
        total: jobs.length,
        target: results.target,
        days_left: results.days_left,
        met: results.met,
      }
    : null;
  return { callBack, replies, approvals, soFar, caughtUp: !callBack.length && !replies.length && !approvals.length };
}
