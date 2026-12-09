import { api } from '../api';
import { toast, toastError, useLoad } from '../ui';

// ponytail: English only (the fork's default language), like Results.tsx.

interface Linked {
  id: string;
  number: string;
  ad_campaign_id: string;
  linked_at: string;
  calls: number;
  missed: number;
  captured: number;
}
export type AdNumbers = { campaigns: Linked[]; free: { id: string; number: string }[]; reload: () => void };

/** One tracking number per campaign (docs/RODI-AD-NUMBERS.md). Load once per table. */
export function useAdNumbers(): AdNumbers | null {
  const { data, reload } = useLoad(() => api.get('/api/ads/campaign-numbers') as Promise<Omit<AdNumbers, 'reload'>>, []);
  return data ? { ...data, reload } : null;
}

export const AdNumberHead = () => <th title="One tracking number per campaign: put it in the ad, its calls count here">Call number</th>;

/** The campaign's number with copy and unlink, its calls since the link; or a button to assign one. */
export function AdNumberCell({ campaignId, numbers }: { campaignId?: string; numbers: AdNumbers | null }) {
  if (!campaignId || !numbers) return <td>–</td>;
  const n = numbers.campaigns.find((c) => c.ad_campaign_id === campaignId);
  const act = (p: Promise<unknown>, done: string) => p.then(() => (toast(done), numbers.reload())).catch(toastError);
  if (!n)
    return (
      <td>
        <button
          type="button"
          className="btn small secondary"
          disabled={!numbers.free.length}
          title={numbers.free.length ? 'Takes the next free tracking number' : 'No free tracking number. Buy one under Calls → Numbers.'}
          onClick={() => act(api.put(`/api/ads/campaigns/${campaignId}/number`, {}), 'Number linked')}
        >
          Assign number
        </button>
      </td>
    );
  return (
    <td>
      <button type="button" className="btn small ghost" title="Copy" onClick={() => navigator.clipboard.writeText(n.number).then(() => toast('Number copied'))}>
        {n.number}
      </button>
      <div className="muted small">
        {n.calls} calls · {n.missed} missed · {n.captured} jobs
      </div>
      <button
        type="button"
        className="btn small ghost"
        onClick={() => confirm('Unlink this number? It rests 30 days before another campaign can use it.') && act(api.del(`/api/ads/campaigns/${campaignId}/number`), 'Number unlinked')}
      >
        Unlink
      </button>
    </td>
  );
}
