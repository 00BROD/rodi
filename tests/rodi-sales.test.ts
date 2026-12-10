import { describe, expect, it } from 'vitest';
import { DEFAULT_DIALER, applyDisposition, withDialerDefaults, type Disposition } from '../server/services/dialer.js';

/** Rodi sales outcomes (docs/RODI-SALES.md): English defaults in call order; saved lists win. */
const byKey = (k: string) => DEFAULT_DIALER.dispositions.find((d) => d.key === k)!;

describe('Rodi sales outcomes', () => {
  it('default outcomes are the English sales set', () => {
    expect(DEFAULT_DIALER.dispositions.map((d) => [d.key, d.label])).toEqual([
      ['no_answer', 'No answer'],
      ['busy', 'Busy'],
      ['voicemail', 'Voicemail, no message'],
      ['voicemail_drop', 'Left voicemail'],
      ['gatekeeper', 'Not the owner'],
      ['callback', 'Call back'],
      ['booked', 'Audit booked'],
      ['not_interested', 'Not interested'],
      ['wrong_number', 'Bad number'],
      ['do_not_call', 'Do not call'],
    ]);
    expect(DEFAULT_DIALER.dispositions.filter((d) => d.positive).map((d) => d.key)).toEqual(['booked']);
    expect(DEFAULT_DIALER.dispositions.filter((d) => d.dnd).map((d) => d.key)).toEqual(['do_not_call']);
  });

  it('a saved outcome list is kept', () => {
    const own: Disposition[] = [{ key: 'won', label: 'Won', kind: 'final', positive: true, dnd: false, tag: '' }];
    expect(withDialerDefaults({ dispositions: own }).dispositions).toEqual(own);
  });

  it('Not the owner retries, Audit booked closes', () => {
    const o = { attempts: 0, maxAttempts: 5, retryMinutes: 120, at: new Date('2026-12-10T17:00:00Z') };
    expect(applyDisposition(byKey('gatekeeper'), o)).toMatchObject({ status: 'pending', attempts: 1, exhausted: false });
    expect(applyDisposition(byKey('gatekeeper'), { ...o, attempts: 4 })).toMatchObject({ status: 'done', exhausted: true });
    expect(applyDisposition(byKey('booked'), o)).toMatchObject({ status: 'done' });
  });
});
