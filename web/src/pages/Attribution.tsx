import { useEffect, useState } from 'react';
import { amount, api, currentLocation, dt, money } from '../api';
import { Icon } from '../icons';
import { Badge, Check, CodeBox, Empty, Field, Input, PageHead, Select, Spinner, Stat, Tabs, Textarea, act, navigate, useLoad } from '../ui';
import { AdsAccounts, AdsReport, RangePicker, ymd } from './Ads';
import { PageSuspense, lazyPages } from '../lazy';
import { useT } from '../i18n';
import { SortableGrid } from '../sortable/Sortable';

const { GoogleConversions } = lazyPages(() => import('./AdsConversions'), 'GoogleConversions');

/** Attribution: where leads, deals and revenue come from (report, ads, tracking settings), plus the contact card and list filter. */

export const srcLabel = (v: string | null | undefined) => (v === 'direct' ? '(direkt)' : v === '(none)' ? '(keins)' : v || '(unbekannt)');
const KIND: Record<string, string> = { visit: 'Besuch', form: 'Formular', booking: 'Termin', chat: 'Chat', purchase: 'Kauf', buy: 'Kauf' };
const GROUPS: [string, string][] = [
  ['source', 'Source'],
  ['source_medium', 'Source / medium'],
  ['campaign', 'Campaign'],
  ['funnel', 'Funnel'],
];
const MODELS: [string, string][] = [
  ['first', 'First touch'],
  ['last', 'Last touch'],
];

export function Attribution({ tab }: { tab?: string }) {
  const t = ['report', 'ads', 'settings'].includes(tab ?? '') ? tab! : 'report';
  const [range, setRange] = useState({ from: ymd(new Date(Date.now() - 29 * 864e5)), to: ymd(new Date()) });
  return (
    <>
      <PageHead title="Attribution" sub="Where your leads, customers and revenue come from. First and last touch, with no third-party tracking." />
      <Tabs
        tabs={[
          ['report', 'Report'],
          ['ads', 'Ads: CPL & ROAS'],
          ['settings', 'Tracking & ad accounts'],
        ]}
        value={t}
        onChange={(v) => navigate(`attribution/${v}`)}
      />
      {t === 'report' && <Report range={range} setRange={(from, to) => setRange({ from, to })} />}
      {t === 'ads' && <AdsReport range={range} setRange={(from, to) => setRange({ from, to })} />}
      {t === 'settings' && (
        <>
          <TrackingSettings />
          <AdsAccounts />
          <PageSuspense>
            <GoogleConversions />
          </PageSuspense>
        </>
      )}
    </>
  );
}

function Report({ range, setRange }: { range: { from: string; to: string }; setRange: (from: string, to: string) => void }) {
  const [group, setGroup] = useState('source_medium');
  const [model, setModel] = useState('first');
  const qs = `from=${range.from}&to=${range.to}&group=${group}&model=${model}`;
  const { data, loading, error } = useLoad(() => api.get(`/api/attribution/report?${qs}`), [qs]);
  const rows: any[] = data?.rows ?? [];
  const tot = data?.totals;
  // One series: revenue when there is any, else leads.
  const metric: 'revenue_cents' | 'leads' = tot?.revenue_cents ? 'revenue_cents' : 'leads';
  const max = Math.max(1, ...rows.map((r) => r[metric]));
  const fmt = (r: any) => (metric === 'revenue_cents' ? money(r.revenue_cents) : `${r.leads} leads`);
  return (
    <>
      <RangePicker from={range.from} to={range.to} onChange={setRange}>
        <div style={{ width: 168 }}>
          <Field label="Group by" tour="attribution-group">
            <Select value={group} onChange={setGroup} options={GROUPS} />
          </Field>
        </div>
        <div style={{ width: 150 }}>
          <Field label="Credit to" tour="attribution-model">
            <Select value={model} onChange={setModel} options={MODELS} />
          </Field>
        </div>
        <a className="btn secondary attr-export" data-tour="attribution-csv" title="Download table as CSV" href={`/api/attribution/report.csv?${qs}&locationId=${encodeURIComponent(currentLocation())}`}>
          <Icon name="download" /> CSV
        </a>
      </RangePicker>
      {error && <p style={{ color: 'var(--red)' }}>{error}</p>}
      {loading && !data ? (
        <Spinner />
      ) : (
        <>
          <SortableGrid id="attribution.stats" className="stats">
            <Stat label="New leads" value={tot?.leads ?? 0} sub="Contacts added in this period" />
            <Stat label="Won deals" value={tot?.deals_won ?? 0} sub={`Deal value ${amount(tot?.deal_value ?? 0, 'USD')}`} />
            <Stat label="Paying customers" value={tot?.customers ?? 0} sub="With a paid invoice" />
            <Stat label="Revenue" value={money(tot?.revenue_cents ?? 0)} sub="Paid invoices, Stripe included" />
          </SortableGrid>
          {rows.length ? (
            <div className="table-wrap">
              <table className="t attr-table">
                <thead>
                  <tr>
                    <th>{GROUPS.find((g) => g[0] === group)?.[1]}</th>
                    <th className="num">Leads</th>
                    <th className="num">Deals</th>
                    <th className="num">Deal value</th>
                    <th className="num">Customers</th>
                    <th className="num">Revenue</th>
                    <th style={{ width: '24%' }}>{metric === 'revenue_cents' ? 'Share of revenue' : 'Share of leads'}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const share = tot?.[metric] ? Math.round((r[metric] / tot[metric]) * 100) : 0;
                    return (
                      <tr key={r.key}>
                        <td>
                          <strong>{r.label}</strong>
                        </td>
                        <td className="num">{r.leads}</td>
                        <td className="num">{r.deals_won}</td>
                        <td className="num">{amount(r.deal_value, 'USD')}</td>
                        <td className="num">{r.customers}</td>
                        <td className="num">{money(r.revenue_cents)}</td>
                        <td>
                          <div className="hbar" title={`${r.label}: ${fmt(r)} (${share}%)`}>
                            <i style={{ width: `${(r[metric] / max) * 100}%` }} />
                            <span>{share}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>No leads or revenue in this period yet.</Empty>
          )}
          <p className="muted small">
            "First touch" credits each lead to the source it first came from. "Last touch" credits the last source before the sale (direct visits do not count). Deals count by the date they were won, revenue by the payment date.
          </p>
        </>
      )}
    </>
  );
}

function TrackingSettings() {
  const s = useLoad(() => api.get('/api/attribution/settings'), []);
  const [f, setF] = useState<any>(null);
  useEffect(() => {
    if (s.data) setF(s.data);
  }, [s.data]);
  if (!f) return <Spinner />;
  const save = async () => {
    const r = await act(() => api.put('/api/attribution/settings', { enabled: f.enabled, cookie: f.cookie, cookie_days: Number(f.cookie_days), banner: f.banner, banner_text: f.banner_text }), 'Saved');
    if (r) s.setData({ ...s.data, ...r });
  };
  return (
    <div className="card" data-tour="attribution-tracking">
      <h2>Tracking</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Funnels, websites and payment links capture UTM parameters, gclid/fbclid, the referring page and the landing page on their own, on your server, without Google Analytics or the Meta pixel. Forms, appointments, chat and purchases carry the source into the contact.
      </p>
      <Check checked={f.enabled} onChange={(v) => setF({ ...f, enabled: v })} label="Track where leads come from" />
      <div className="grid2">
        <Field label="Visitor cookie" hint="Without a cookie, only the page view where the form is sent counts.">
          <Select
            value={f.cookie}
            onChange={(v) => setF({ ...f, cookie: v })}
            options={[
              ['consent', 'Only with consent (recommended)'],
              ['always', 'Always (only with your own legal basis)'],
              ['never', 'Never'],
            ]}
          />
        </Field>
        <Field label="Cookie lifetime (days)">
          <Input type="number" min={1} max={730} value={f.cookie_days} onChange={(v) => setF({ ...f, cookie_days: v })} />
        </Field>
      </div>
      <Check checked={f.banner} onChange={(v) => setF({ ...f, banner: v })} label='Show a small notice with "Accept / No" on funnel pages (only with "Only with consent")' />
      {f.banner && (
        <Field label="Notice text">
          <Textarea value={f.banner_text} onChange={(v) => setF({ ...f, banner_text: v })} />
        </Field>
      )}
      <p>
        <button className="btn" onClick={save}>
          Save
        </button>
      </p>
      <hr />
      <h3>Other websites (WordPress and others)</h3>
      <p className="muted small">This script tracks the source there too and passes it to embedded forms, appointment booking, payment links and live chat:</p>
      <CodeBox text={s.data.snippet} />
      <p className="muted small">
        Consent: your cookie banner sets <code>window.pghlConsent = true</code> (or calls <code>pghl.consent(true)</code>) or the cookie <code>pghl_consent=1</code>. <code>false</code>/<code>0</code> means no. The browser's Global Privacy Control counts as no. On funnel pages the link <code>/pghl-consent?v=1</code> (or <code>?v=0</code>) sets the choice.
      </p>
    </div>
  );
}

/** Card on the contact page: first/last touch and the visit history. */
export function ContactAttribution({ contactId }: { contactId: string }) {
  const { data } = useLoad(() => api.get(`/api/contacts/${contactId}/attribution`).catch(() => null), [contactId]);
  const t = useT('contacts');
  if (!data) return null;
  const s = data.summary;
  const touch = (p: 'first' | 'last') => (
    <div style={{ marginBottom: 10 }}>
      <div className="muted small">{p === 'first' ? t('Erster Kontakt') : t('Letzter Kontakt')}</div>
      <div>
        <strong>{t(srcLabel(s[`${p}_source`]))}</strong> / {t(srcLabel(s[`${p}_medium`]))} {s[`${p}_campaign`] ? <Badge tone="blue">{s[`${p}_campaign`]}</Badge> : null}
      </div>
      <div className="muted small">
        {dt(s[`${p}_at`])}
        {s[`${p}_funnel_name`] ? ` · ${s[`${p}_funnel_name`]}` : ''}
      </div>
    </div>
  );
  return (
    <div className="card">
      <h2>{t('Herkunft')}</h2>
      {s ? (
        <>
          {touch('first')}
          {s.last_touch_id !== s.first_touch_id && touch('last')}
          <details className="attr-history">
            <summary>{t('Verlauf ({n})', { n: data.touches.length })}</summary>
            <ul className="timeline">
              {data.touches.map((x: any) => (
                <li key={x.id}>
                  <span className="muted small" style={{ minWidth: 92 }}>
                    {dt(x.created_at)}
                  </span>
                  <span>
                    <Badge>{KIND[x.kind] ? t(KIND[x.kind]) : x.kind}</Badge> {t(srcLabel(x.source))} / {t(srcLabel(x.medium))}
                    {x.campaign ? ` · ${x.campaign}` : ''}
                    {x.ref ? ` · ${t('Affiliate {ref}', { ref: x.ref })}` : ''}
                    <div className="muted small attr-url">{[x.landing_page, x.referrer && t('von {referrer}', { referrer: x.referrer }), x.gclid && 'gclid', x.fbclid && 'fbclid'].filter(Boolean).join(' · ')}</div>
                  </span>
                </li>
              ))}
            </ul>
          </details>
        </>
      ) : (
        <p className="muted">{t('Keine Angaben – z. B. importiert, manuell angelegt oder ohne Einwilligung.')}</p>
      )}
    </div>
  );
}

// --- contact list filter -------------------------------------------------------------------------
export type AttrFilter = { attr_source?: string; attr_campaign?: string; attr_touch?: string };
export const attrQs = (f: AttrFilter) =>
  Object.entries(f)
    .filter(([, v]) => v)
    .map(([k, v]) => `&${k}=${encodeURIComponent(String(v))}`)
    .join('');
export const pickAttr = (f: any): AttrFilter => ({ attr_source: f?.attr_source ?? '', attr_campaign: f?.attr_campaign ?? '', attr_touch: f?.attr_touch ?? '' });

export function AttributionFilter({ value, onChange }: { value: AttrFilter; onChange: (v: AttrFilter) => void }) {
  // Part of the contact list: translated with it (contacts catalog).
  const t = useT('contacts');
  const { data } = useLoad(() => api.get('/api/attribution/sources').catch(() => null), []);
  if (!data || (!data.sources.length && !value.attr_source)) return null;
  return (
    <>
      <div style={{ width: 170 }}>
        <Select value={value.attr_source} onChange={(v) => onChange({ ...value, attr_source: v })} placeholder={t('Alle Quellen')} options={[...data.sources.map((s: string) => [s, t(srcLabel(s))] as [string, string]), ['__none__', t('(ohne Herkunft)')]]} />
      </div>
      {data.campaigns.length > 0 && (
        <div style={{ width: 170 }}>
          <Select value={value.attr_campaign} onChange={(v) => onChange({ ...value, attr_campaign: v })} placeholder={t('Alle Kampagnen')} options={data.campaigns} />
        </div>
      )}
      {(value.attr_source || value.attr_campaign) && value.attr_source !== '__none__' && (
        <div style={{ width: 160 }}>
          <Select
            value={value.attr_touch}
            onChange={(v) => onChange({ ...value, attr_touch: v })}
            options={[
              ['', t('Erster oder letzter')],
              ['first', t('Erster Kontakt')],
              ['last', t('Letzter Kontakt')],
            ]}
          />
        </div>
      )}
    </>
  );
}
