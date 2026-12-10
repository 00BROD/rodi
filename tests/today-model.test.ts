import { describe, expect, it } from 'vitest';
import { todayModel, type Job } from '../web/src/pages/today-model';

const job = (call_id: string, at: string, callback: Job['callback']): Job => ({
  call_id,
  at,
  callback,
  name: call_id,
  phone: '+15105550100',
  vehicle: 'Civic',
  problem: 'Brakes',
});
const now = new Date('2026-12-09T15:00:00');
const g = (jobs: Job[]) => ({ target: 10, days_left: 12, met: false, jobs });

describe('Today model (web/src/pages/today-model.ts)', () => {
  it('lists overdue callbacks before due ones, oldest first; called-back jobs never listed', () => {
    const m = todayModel(
      g([
        job('due-new', '2026-12-09T14:00:00', 'waiting'),
        job('done', '2026-12-09T09:00:00', 'on_time'),
        job('late', '2026-12-08T09:00:00', 'late'),
        job('over-new', '2026-12-08T12:00:00', 'overdue'),
        job('due-old', '2026-12-09T10:00:00', 'waiting'),
        job('over-old', '2026-12-07T12:00:00', 'overdue'),
      ]),
      [],
      [],
      [],
      now,
    );
    expect(m.callBack.map((j) => j.call_id)).toEqual(['over-old', 'over-new', 'due-old', 'due-new']);
    expect(m.soFar).toMatchObject({ today: 3, total: 6, target: 10, days_left: 12 });
    expect(m.caughtUp).toBe(false);
  });

  it('drops sections the login has no area for (null) and caps replies at 5', () => {
    const unread = Array.from({ length: 7 }, (_, i) => ({ id: `c${i}`, last_message: 'hi', last_message_at: now.toISOString() }));
    const m = todayModel(null, unread, null, [{ id: 'p1', link_title: 'December posts' }], now);
    expect(m.soFar).toBeNull();
    expect(m.callBack).toEqual([]);
    expect(m.replies).toHaveLength(5);
    expect(m.approvals).toEqual([{ id: 'p1', kind: 'post', text: 'December posts' }]);
  });

  it('is caught up only when nothing needs doing', () => {
    expect(todayModel(g([job('done', '2026-12-09T09:00:00', 'on_time')]), [], [], [], now).caughtUp).toBe(true);
    expect(todayModel(null, null, null, null, now).caughtUp).toBe(true);
    expect(todayModel(null, null, [{ id: 'a1', summary: 'Raise budget to $40/day' }], null, now).caughtUp).toBe(false);
  });
});
