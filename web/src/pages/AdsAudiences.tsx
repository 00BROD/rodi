import { useEffect, useState } from 'react';
import { api, dt } from '../api';
import { Icon } from '../icons';
import { Badge, Check, Empty, Field, Input, Link, Select, Spinner, TagInput, Textarea, act, confirmAsk, useLoad } from '../ui';
import { AdsModal, PlatformBadge, type Platform } from './AdsKit';
import { MoreFields } from '../areas/fields';
import { GoogleLeadsCard } from './GoogleLeads';
import { productName } from '../i18n';

/** Zielgruppen (customer lists from smart lists, lookalikes) and Lead-Formulare (instant forms, lead import). */

// --- audiences ---------------------------------------------------------------------------------------------------

export function AdsAudiences() {
  const { data, loading, reload } = useLoad(() => api.get<any[]>('/api/ads/audiences'), []);
  const [modal, setModal] = useState<null | { kind: 'new' } | { kind: 'sync' | 'lookalike'; a: any }>(null);
  return (
    <>
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <h2 style={{ margin: 0 }}>Audiences from smart lists</h2>
            <p className="muted small" style={{ margin: '4px 0 0' }}>
              Your contacts as a customer list on Meta (Custom Audience) or Google (Customer Match). Only SHA-256 hashes are sent. On Meta you can turn them into lookalikes.
            </p>
          </div>
          <button className="btn" data-tour="ads-audience-new" onClick={() => setModal({ kind: 'new' })}>
            + Audience
          </button>
        </div>
      </div>
      {loading && !data ? (
        <Spinner />
      ) : !data?.length ? (
        <Empty>No audiences yet. Create a smart list (Contacts) and turn it into an audience.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>Audience</th>
                <th>Source</th>
                <th>Status</th>
                <th className="num">Sent</th>
                <th>Last sync</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.map((a) => (
                <tr key={a.id}>
                  <td>
                    <PlatformBadge platform={a.platform} /> <strong>{a.name}</strong>
                    {a.kind === 'lookalike' && <span className="muted small"> · Lookalike {a.country} {a.ratio ? `${Math.round(a.ratio * 100)}%` : ''}</span>}
                  </td>
                  <td className="muted">{a.kind === 'lookalike' ? 'from an audience' : a.smart_list_name ? `Smart list "${a.smart_list_name}"` : '–'}</td>
                  <td>
                    <Badge tone={a.status === 'ready' ? 'green' : a.status === 'error' ? 'red' : 'gray'}>{a.status === 'ready' ? 'Ready' : a.status === 'error' ? 'Error' : 'Running'}</Badge>
                    {a.last_error && <div className="small" style={{ color: 'var(--red)' }}>{a.last_error}</div>}
                  </td>
                  <td className="num">{a.kind === 'lookalike' ? '–' : `${a.sent}${a.skipped ? ` (${a.skipped} skipped)` : ''}`}</td>
                  <td className="muted">{dt(a.last_sync_at)}</td>
                  <td className="ads-actions">
                    {a.kind === 'customer_list' && a.smart_list_id && (
                      <button className="btn small secondary" onClick={() => setModal({ kind: 'sync', a })}>
                        Update
                      </button>
                    )}
                    {a.platform === 'meta' && a.kind === 'customer_list' && a.status === 'ready' && (
                      <button className="btn small secondary" onClick={() => setModal({ kind: 'lookalike', a })}>
                        Lookalike
                      </button>
                    )}
                    <button className="btn small ghost" onClick={async () => confirmAsk(`Delete audience "${a.name}"${a.platform_id ? ' (also on the platform)' : ''}?`) && (await act(() => api.del(`/api/ads/audiences/${a.id}`), 'Deleted'), reload())}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">
        Meta needs at least 100 matched people, Google 1,000 or more depending on the list, before a list can serve ads. New lists on Google fill within up to 48 hours. Opted-out contacts ("Do not disturb") are never sent.
      </p>
      {modal?.kind === 'new' && <AudienceModal onClose={() => setModal(null)} onDone={() => (setModal(null), reload())} />}
      {modal?.kind === 'sync' && <AudienceModal sync={modal.a} onClose={() => setModal(null)} onDone={() => (setModal(null), reload())} />}
      {modal?.kind === 'lookalike' && <LookalikeModal a={modal.a} onClose={() => setModal(null)} onDone={() => (setModal(null), reload())} />}
    </>
  );
}

const CONSENT = 'I confirm: the contacts on this list agreed to have their data used for advertising. Only SHA-256 hashes of email, phone and name are sent.';

function AudienceModal({ sync, onClose, onDone }: { sync?: any; onClose: () => void; onDone: () => void }) {
  const lists = useLoad(() => api.get<any[]>('/api/smart-lists').catch(() => []), []);
  const conns = useLoad(() => api.get<any>('/api/ads/overview').catch(() => null), []);
  const [platform, setPlatform] = useState<Platform>(sync?.platform ?? 'meta');
  const [name, setName] = useState('');
  const [list, setList] = useState(sync?.smart_list_id ?? '');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<any>(null);
  useEffect(() => {
    if (!list) return setPreview(null);
    api.get(`/api/ads/audiences/preview?platform=${platform}&smart_list_id=${list}`).then(setPreview).catch(() => setPreview(null));
  }, [list, platform]);
  const go = async () => {
    setBusy(true);
    const r = await act(() => (sync ? api.post(`/api/ads/audiences/${sync.id}/sync`, { consent }) : api.post('/api/ads/audiences', { platform, name, smart_list_id: list, consent })), sync ? 'Updated' : 'Audience created');
    setBusy(false);
    if (r) onDone();
  };
  return (
    <AdsModal
      title={sync ? `Update audience "${sync.name}"` : 'Audience from smart list'}
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn" disabled={busy || !consent || !list || (!sync && !name.trim()) || !preview?.usable} onClick={go}>
            {busy ? 'Sending…' : sync ? 'Send now' : 'Create and send'}
          </button>
        </>
      }
    >
      {!sync && (
        <>
          <Field label="Platform">
            <Select value={platform} onChange={(v) => setPlatform(v as Platform)} options={[['meta', `Meta${conns.data && !conns.data.connected.meta ? ' (not connected)' : ''}`], ['google', `Google Ads${conns.data && !conns.data.connected.google ? ' (not connected)' : ''}`]]} />
          </Field>
          <Field label="Name">
            <Input value={name} onChange={setName} placeholder="e.g. Past customers" />
          </Field>
        </>
      )}
      <Field label="Smart list" hint="The contacts the smart list holds right now">
        <Select value={list} onChange={setList} placeholder="Choose…" options={(lists.data ?? []).map((l) => [l.id, l.name] as [string, string])} />
      </Field>
      {preview && (
        <p className="small">
          <strong>{preview.usable}</strong> of {preview.total} contacts will be sent
          {preview.skipped.opted_out > 0 && ` · ${preview.skipped.opted_out} opted out`}
          {preview.skipped.no_identifier > 0 && ` · ${preview.skipped.no_identifier} without email/phone`}.
        </p>
      )}
      <Check checked={consent} onChange={setConsent} label={CONSENT} />
    </AdsModal>
  );
}

function LookalikeModal({ a, onClose, onDone }: { a: any; onClose: () => void; onDone: () => void }) {
  const [country, setCountry] = useState('US');
  const [ratio, setRatio] = useState('1');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const r = await act(() => api.post(`/api/ads/audiences/${a.id}/lookalike`, { country, ratio: Number(ratio) / 100 }), 'Lookalike created. Meta builds it within 24 hours');
    setBusy(false);
    if (r) onDone();
  };
  return (
    <AdsModal
      title="Create lookalike"
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn" disabled={busy || country.length !== 2} onClick={go}>
            Create lookalike
          </button>
        </>
      }
    >
      <p>
        Meta finds people who look like the contacts in <strong>"{a.name}"</strong>.
      </p>
      <div className="grid2">
        <Field label="Country" hint="Two-letter code, e.g. US">
          <Input value={country} onChange={(v) => setCountry(v.toUpperCase().slice(0, 2))} />
        </Field>
        <Field label="Size" hint="1% = most similar, 20% = broader">
          <Select value={ratio} onChange={setRatio} options={['1', '2', '3', '5', '10', '15', '20'].map((v) => [v, `${v}%`] as [string, string])} />
        </Field>
      </div>
    </AdsModal>
  );
}

// --- leads ------------------------------------------------------------------------------------------------------------

const QUESTION_LABEL: Record<string, string> = { FULL_NAME: 'Name', FIRST_NAME: 'First name', LAST_NAME: 'Last name', EMAIL: 'Email', PHONE: 'Phone', CITY: 'City', ZIP: 'ZIP code', STREET_ADDRESS: 'Street', COMPANY_NAME: 'Company', JOB_TITLE: 'Job title', STATE: 'State', COUNTRY: 'Country', DOB: 'Birthday', GENDER: 'Gender' };
const STANDARD: [string, string][] = [['FULL_NAME', 'Full name'], ['EMAIL', 'Email'], ['PHONE', 'Phone'], ['CITY', 'City'], ['ZIP', 'ZIP code'], ['COMPANY_NAME', 'Company']];

export function LeadFormModal({ onClose, onCreated }: { onClose: () => void; onCreated: (f: any) => void }) {
  const [f, setF] = useState({ name: '', headline: '', description: '', privacy_url: '', thank_title: 'Thanks!', thank_body: 'We will get back to you soon.', thank_url: '' });
  const [std, setStd] = useState<string[]>(['FULL_NAME', 'EMAIL', 'PHONE']);
  const [custom, setCustom] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF({ ...f, [k]: v });
  const go = async () => {
    setBusy(true);
    const r = await act(
      () =>
        api.post('/api/ads/leadforms', {
          name: f.name,
          headline: f.headline,
          description: f.description,
          questions: [...std, ...custom.filter(Boolean).map((label) => ({ type: 'CUSTOM', label }))],
          privacy_url: f.privacy_url,
          thank_you: { title: f.thank_title, body: f.thank_body, url: f.thank_url },
        }),
      'Instant form created on Meta',
    );
    setBusy(false);
    if (r) onCreated(r);
  };
  return (
    <AdsModal
      title="New instant form"
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn" disabled={busy || !f.name.trim() || !f.privacy_url.trim() || !std.length} onClick={go}>
            {busy ? 'Creating…' : 'Create on Meta'}
          </button>
        </>
      }
    >
      <div className="grid2">
        <Field label="Form name" hint="Only you see this">
          <Input value={f.name} onChange={(v) => set('name', v)} placeholder="Fall brake special" />
        </Field>
        <Field label="Privacy policy link (required)" hint="Starts with https://">
          <Input value={f.privacy_url} onChange={(v) => set('privacy_url', v)} placeholder="https://" />
        </Field>
      </div>
      <h3>Questions</h3>
      <div className="ads-langs">
        {STANDARD.map(([k, label]) => (
          <Check key={k} checked={std.includes(k)} onChange={(v) => setStd(v ? [...std, k] : std.filter((x) => x !== k))} label={label} />
        ))}
      </div>
      {/* Einfach-Modus: headline, short text, own questions and the thank-you page (good defaults) behind one toggle */}
      <MoreFields id="ads-leadform" values={[f.headline, f.description, custom, f.thank_title !== 'Thanks!', f.thank_body !== 'We will get back to you soon.', f.thank_url]}>
        <div className="grid2">
          <Field label="Headline (optional)">
            <Input value={f.headline} onChange={(v) => set('headline', v)} maxLength={60} />
          </Field>
          <Field label="Short text (optional)">
            <Input value={f.description} onChange={(v) => set('description', v)} />
          </Field>
        </div>
        <Field label="Your own questions" hint="Answers are saved as a field on the contact and in the note">
          <TagInput value={custom} onChange={setCustom} placeholder="Question + Enter, e.g. What is your vehicle make and model?" />
        </Field>
        <h3>Thank-you page</h3>
        <div className="grid2">
          <Field label="Title">
            <Input value={f.thank_title} onChange={(v) => set('thank_title', v)} maxLength={60} />
          </Field>
          <Field label="Link (optional)">
            <Input value={f.thank_url} onChange={(v) => set('thank_url', v)} placeholder="https://" />
          </Field>
        </div>
        <Field label="Text">
          <Textarea rows={2} value={f.thank_body} onChange={(v) => set('thank_body', v)} />
        </Field>
      </MoreFields>
    </AdsModal>
  );
}

export function AdsLeads() {
  const status = useLoad(() => api.get<any>('/api/ads/leads/status').catch(() => null), []);
  const forms = useLoad(() => api.get<any[]>('/api/ads/leadforms').catch(() => []), []);
  const leads = useLoad(() => api.get<any[]>('/api/ads/leads').catch(() => []), []);
  const [newForm, setNewForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tags, setTags] = useState<string[] | null>(null);
  const s = status.data;
  const run = async (fn: () => Promise<any>, ok: string) => {
    setBusy(true);
    const r = await act(fn, ok);
    setBusy(false);
    status.reload();
    leads.reload();
    return r;
  };
  if (status.loading && !s) return <Spinner />;
  return (
    <>
      <div className="card" data-tour="ads-leads-enable">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: 0 }}>Leads from Meta lead ads</h2>
            <p className="muted small" style={{ margin: '4px 0 0' }}>
              Every response becomes a contact (with tags, answers as a note, campaign as source) and starts automations with the trigger "New lead from ad".
            </p>
          </div>
          {s?.enabled ? <Badge tone="green">Import on</Badge> : <Badge>Import off</Badge>}
        </div>
        {!s?.page ? (
          <p className="muted">
            This needs a connected Facebook page. Go to <Link to="ads/connections">Connections</Link>, connect with the "Lead forms" option and choose the page.
          </p>
        ) : (
          <>
            <p className="small">
              Page: <strong>{s.page.name || s.page.id}</strong>
              {!s.page_token && <span style={{ color: 'var(--red)' }}> · no page access. Reconnect with "Lead forms"</span>}
              {s.polled_at && <span className="muted"> · last fetched {dt(s.polled_at)}</span>}
            </p>
            <Field label="Tags for new leads" hint='Also start "Tag added" automations'>
              <TagInput value={tags ?? s.tags} onChange={setTags} placeholder="Tag + Enter" />
            </Field>
            <div className="actions">
              {!s.enabled ? (
                <button className="btn" disabled={busy || !s.page_token} onClick={() => run(async () => { const r = await api.post('/api/ads/leads/enable', { tags: tags ?? s.tags }); if (r.warning) await act(() => Promise.reject(new Error(r.warning))); return r; }, 'Lead import is on')}>
                  Turn on lead import
                </button>
              ) : (
                <>
                  <button className="btn secondary" disabled={busy || !tags} onClick={() => run(() => api.put('/api/ads/leads/settings', { tags }), 'Saved')}>
                    Save tags
                  </button>
                  <button className="btn secondary" disabled={busy} onClick={() => run(() => api.post('/api/ads/leads/poll', {}), 'Fetched')}>
                    <Icon name="refresh" /> Fetch now
                  </button>
                  <button className="btn ghost" disabled={busy} onClick={() => confirmAsk('Turn off lead import?') && run(() => api.post('/api/ads/leads/disable', {}), 'Turned off')}>
                    Turn off
                  </button>
                </>
              )}
            </div>
            <details className="ads-more">
              <summary>Set up the webhook on Meta (once per Meta app)</summary>
              <p className="small">
                Meta app → Webhooks → object <em>Page</em> → callback URL <code>{s.webhook_url}</code>, verify token <code>{s.verify_token}</code>, subscribe to the field <code>leadgen</code>. Without a webhook, {productName()} fetches leads every 10 minutes. Details in docs/ads-manager.md.
              </p>
            </details>
          </>
        )}
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>Instant forms</h2>
          <button className="btn" disabled={!s?.page_token} onClick={() => setNewForm(true)}>
            + Form
          </button>
        </div>
        {(forms.data ?? []).length === 0 ? (
          <p className="muted">No forms from {productName()} yet. Create one and pick it in the campaign.</p>
        ) : (
          <div className="table-wrap" style={{ marginTop: 10 }}>
            <table className="t">
              <thead>
                <tr>
                  <th>Form</th>
                  <th>Questions</th>
                  <th>Created</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {forms.data!.map((f) => (
                  <tr key={f.id}>
                    <td>
                      <strong>{f.name}</strong>
                    </td>
                    <td className="muted">{(f.spec?.questions ?? []).map((q: any) => (typeof q === 'string' ? QUESTION_LABEL[q] ?? q : q.label)).join(', ')}</td>
                    <td className="muted">{dt(f.created_at)}</td>
                    <td className="ads-actions">
                      <button className="btn small ghost" onClick={async () => confirmAsk(`Archive form "${f.name}"?`) && (await act(() => api.del(`/api/ads/leadforms/${f.id}`), 'Archived'), forms.reload())}>
                        Archive
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {(leads.data ?? []).length > 0 && (
        <div className="card">
          <h2>Recently imported leads</h2>
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Contact</th>
                  <th>Campaign</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {leads.data!.slice(0, 20).map((l) => (
                  <tr key={l.leadgen_id}>
                    <td className="muted">{dt(l.created_at)}</td>
                    <td>{l.contact_id ? <Link to={`contacts/${l.contact_id}`}>{[l.first_name, l.last_name].filter(Boolean).join(' ') || l.email || 'Contact'}</Link> : '–'}</td>
                    <td className="muted">{l.campaign_name || '–'}</td>
                    <td>
                      <Badge tone={l.status === 'imported' ? 'green' : l.status === 'failed' ? 'red' : 'gray'}>{l.status === 'imported' ? 'Imported' : l.status === 'failed' ? 'Error' : 'Skipped'}</Badge>
                      {l.error && <span className="muted small"> {l.error}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {newForm && <LeadFormModal onClose={() => setNewForm(false)} onCreated={() => (setNewForm(false), forms.reload())} />}
      <GoogleLeadsCard />
    </>
  );
}
