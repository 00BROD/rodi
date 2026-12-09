import { useState } from 'react';
import { ago, api, d, dt, euro } from '../api';
import { useSession, type Branding } from '../session';
import { useAppInfo } from '../demo';
import { LearnLink } from '../tour/learn';
import { AcademyWelcome } from '../tour/welcome';
// The default tab is in this chunk; every other tab loads when opened (web/src/lazy.tsx).
import { PageSuspense, lazyPages } from '../lazy';
const { ResultsBoard } = lazyPages(() => import('./Results'), 'ResultsBoard');
const { AllTasks, ApiAndMcp, AuditLog, MailAccounts } = lazyPages(() => import('./AgencyPlatform'), 'AllTasks', 'ApiAndMcp', 'AuditLog', 'MailAccounts');
import { ProjectsOverview } from './Project';
const { AllContacts, AllDeals } = lazyPages(() => import('./AgencyLists'), 'AllContacts', 'AllDeals');
const { AgencyDocs } = lazyPages(() => import('./Docs'), 'AgencyDocs');
const { SupabaseMirror } = lazyPages(() => import('./SupabaseMirror'), 'SupabaseMirror');
const { SaasAdmin } = lazyPages(() => import('./Saas'), 'SaasAdmin');
const { CloudConsole } = lazyPages(() => import('./CloudConsole'), 'CloudConsole');
const { OAuthApps } = lazyPages(() => import('./OAuthConnect'), 'OAuthApps');
const { MailboxAgencyCard } = lazyPages(() => import('./Mailboxes'), 'MailboxAgencyCard');
const { LoginSettings } = lazyPages(() => import('./LoginSettings'), 'LoginSettings');
const { TodoistSync } = lazyPages(() => import('./TodoistSync'), 'TodoistSync');
const { OpenShortsSetup } = lazyPages(() => import('./VideoStudio'), 'OpenShortsSetup');
const { AgencyIntegrationsHub } = lazyPages(() => import('./Integrations'), 'AgencyIntegrationsHub');
const { AiTools } = lazyPages(() => import('./AiTools'), 'AiTools');
const { AiConnections } = lazyPages(() => import('./AiConnections'), 'AiConnections');
const { ComposioAgencySetup } = lazyPages(() => import('./Composio'), 'ComposioAgencySetup');
const { NangoAgencySetup } = lazyPages(() => import('./Nango'), 'NangoAgencySetup');
const { CogneeAgencySetup } = lazyPages(() => import('./CogneeAgency'), 'CogneeAgencySetup');
const { McpServers } = lazyPages(() => import('./McpServers'), 'McpServers');
const { PartnerLinks } = lazyPages(() => import('./PartnerLinks'), 'PartnerLinks');
const { BrandingLook, LogoPreview, LogoSet } = lazyPages(() => import('../theme/BrandingLook'), 'BrandingLook', 'LogoPreview', 'LogoSet');
import { SignupLink } from '../referrals';
import { Badge, Check, CodeBox, Empty, Field, Input, Modal, PageHead, Select, Spinner, Textarea, act, confirmAsk, navigate, toast, useLoad } from '../ui';
import { SnapshotTemplates } from './SnapshotTemplates';
import { Slot } from '../slots';
import { AgencyTabs } from '../areas/SettingsTabs';
import { MoreFields } from '../areas/fields';
import { DEFAULT_CLIENT_PERMS, PermissionPicker } from './PermissionPicker';
const { AgencyFeedback } = lazyPages(() => import('./FeedbackAdmin'), 'AgencyFeedback');
const { SystemHealth } = lazyPages(() => import('./SystemHealth'), 'SystemHealth');
const { UmzugAssistent } = lazyPages(() => import('./UmzugAssistent'), 'UmzugAssistent');


export function DomainBadge({ status }: { status?: { status: string; message?: string } }) {
  if (!status) return null;
  const map: Record<string, [string, any]> = {
    active: ['HTTPS active', 'green'],
    pending_dns: ['waiting for DNS', 'yellow'],
    pending: ['being set up', 'blue'],
    unverified: ['not verified', 'yellow'],
    error: ['Error', 'red'],
  };
  const [label, tone] = map[status.status] ?? [status.status, 'gray'];
  return (
    <span title={status.message}>
      <Badge tone={tone}>{label}</Badge>
    </span>
  );
}

function randomPassword() {
  const a = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.getRandomValues(new Uint32Array(14)), (n) => a[n % a.length]).join('');
}


function NewClient({ snapshots, onClose, onDone }: { snapshots: any[]; onClose: () => void; onDone: (r: any) => void }) {
  const [f, setF] = useState<any>({ name: '', timezone: 'America/Los_Angeles', email: '', phone: '', website: '', snapshot_id: '', activate_workflows: false });
  const [login, setLogin] = useState(false);
  const [u, setU] = useState<any>({ email: '', name: '', password: randomPassword(), permissions: DEFAULT_CLIENT_PERMS });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const r = await act(() => api.post('/api/agency/clients', { ...f, user: login ? u : undefined }));
    setBusy(false);
    if (r) onDone({ ...r, password: login ? u.password : undefined });
  };
  return (
    <Modal
      title="New client"
      onClose={onClose}
      wide
      footer={
        <button className="btn" disabled={!f.name || busy} onClick={save}>
          Create client
        </button>
      }
    >
      <div className="grid2">
        <Field label="Company name *">
          <Input value={f.name} onChange={(v) => setF({ ...f, name: v })} autoFocus />
        </Field>
        <Field label="Company email (receives notifications)">
          <Input value={f.email} onChange={(v) => setF({ ...f, email: v })} />
        </Field>
      </div>
      <MoreFields id="agency-new-client" values={[f.website, f.timezone !== 'America/Los_Angeles' && f.timezone]}>
        <div className="grid2">
          <Field label="Time zone">
            <Input value={f.timezone} onChange={(v) => setF({ ...f, timezone: v })} />
          </Field>
          <Field label="Website">
            <Input value={f.website} onChange={(v) => setF({ ...f, website: v })} />
          </Field>
        </div>
      </MoreFields>
      <Field label="Starter pack (snapshot)" hint="Copies websites (with blog), funnels, forms, calendars, workflows, pipelines, templates, courses and community groups. No contacts, participants or posts.">
        <Select value={f.snapshot_id} onChange={(v) => setF({ ...f, snapshot_id: v })} placeholder="– start empty –" options={snapshots.map((s) => [s.id, `${s.name} (${s.summary.funnels} site projects, ${s.summary.workflows} workflows)`])} />
      </Field>
      {f.snapshot_id && <Check checked={f.activate_workflows} onChange={(v) => setF({ ...f, activate_workflows: v })} label="Activate workflows right away (otherwise as draft)" />}
      <hr />
      <Check checked={login} onChange={setLogin} label="Create a login for the client" />
      {login && (
        <>
          <div className="grid3">
            <Field label="Email">
              <Input value={u.email} onChange={(v) => setU({ ...u, email: v })} />
            </Field>
            <Field label="Name">
              <Input value={u.name} onChange={(v) => setU({ ...u, name: v })} />
            </Field>
            <Field label="Password">
              <Input value={u.password} onChange={(v) => setU({ ...u, password: v })} />
            </Field>
          </div>
          <MoreFields id="agency-new-client-perms" label="Restrict areas">
            <Field label="Can see">
              <PermissionPicker value={u.permissions} onChange={(v) => setU({ ...u, permissions: v })} />
            </Field>
          </MoreFields>
        </>
      )}
    </Modal>
  );
}

function Clients() {
  const session = useSession();
  const overview = useLoad(() => api.get<any[]>('/api/agency/overview'), []);
  const snapshots = useLoad(() => api.get<any[]>('/api/snapshots'), []);
  const [modal, setModal] = useState(false);
  const [done, setDone] = useState<any>(null);
  const [brand, setBrand] = useState<any>(null);
  const open = (id: string) => session.switchLocation(id);
  if (!overview.data) return <Spinner />;
  const list = overview.data;
  return (
    <>
      <div className="row" style={{ marginBottom: 12, justifyContent: 'space-between' }}>
        <span className="muted">
          {list.length} clients · {list.reduce((n, l) => n + l.contacts, 0)} contacts · {list.reduce((n, l) => n + l.funnels.length, 0)} websites/funnels
        </span>
        <button className="btn" data-tour="clients-new" onClick={() => setModal(true)}>
          + New client
        </button>
      </div>
      <div className="table-wrap" data-tour="clients-list">
        <table className="t">
          <thead>
            <tr>
              <th>Client</th>
              <th>Contacts</th>
              <th>Leads (30 d)</th>
              <th>Pipeline</th>
              <th>Appointments</th>
              <th>Websites & funnels</th>
              <th>Logins</th>
              <th>Active</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {list.map((l) => (
              <tr key={l.id}>
                <td>
                  <strong>{l.name}</strong>
                  {l.unread > 0 && (
                    <>
                      {' '}
                      <Badge tone="blue">{l.unread} unread</Badge>
                    </>
                  )}
                  <div className="muted small">since {d(l.created_at)}</div>
                </td>
                <td>{l.contacts}</td>
                <td>
                  {l.new_contacts} <span className="muted small">· {l.submissions} forms</span>
                </td>
                <td>{euro(l.open_value)}</td>
                <td>{l.appointments}</td>
                <td className="small">
                  {l.funnels.map((f: any) => (
                    <div key={f.id}>
                      <a href={f.url} target="_blank" rel="noreferrer">
                        {f.domain || f.name}
                      </a>{' '}
                      {f.domain && <DomainBadge status={f.domain_status} />}
                    </div>
                  ))}
                  {!l.funnels.length && <span className="muted">–</span>}
                </td>
                <td>{l.users}</td>
                <td className="muted small">{l.last_activity ? ago(l.last_activity) : '–'}</td>
                <td className="actions">
                  <button className="btn small" onClick={() => open(l.id)}>
                    Open
                  </button>
                  <button
                    className="btn small secondary"
                    onClick={async () => {
                      const r = await act(() => api.post('/api/snapshots', { location_id: l.id, name: `${l.name} – template` }), 'Snapshot created');
                      if (r) snapshots.reload();
                    }}
                  >
                    Save as template
                  </button>
                  <button className="btn small secondary" onClick={() => setBrand(l)}>
                    Branding
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {brand && (
        <Modal title={`Branding: ${brand.name}`} onClose={() => setBrand(null)} wide>
          <BrandingSettings locationId={brand.id} onSaved={() => setBrand(null)} />
        </Modal>
      )}
      {modal && (
        <NewClient
          snapshots={snapshots.data ?? []}
          onClose={() => setModal(false)}
          onDone={(r) => {
            setModal(false);
            setDone(r);
            overview.reload();
            session.reload();
          }}
        />
      )}
      {done && (
        <Modal title={`${done.location.name} has been created`} onClose={() => setDone(null)} footer={<button className="btn" onClick={() => (setDone(null), open(done.location.id))}>Switch to client</button>}>
          {done.created && (
            <p>
              From the snapshot: {done.created.funnels.length} websites/funnels, {done.created.forms.length} forms, {done.created.calendars.length} calendars, {done.created.workflows.length} workflows.
            </p>
          )}
          {done.user && (
            <>
              <p>Client access (note it down now, the password will not be shown again):</p>
              <CodeBox text={`${location.origin}/app  ·  ${done.user.email}  ·  ${done.password}`} />
            </>
          )}
          <p className="muted">Next step: enter the domain in the client's Funnels & websites.</p>
        </Modal>
      )}
    </>
  );
}

/** A snapshot made with "Wissen mitnehmen" (agents, notes, wiki, help centre, learnings – server/modules/knowledge-snapshot.ts). */
const hasKnowledge = (s: any) => !!(s?.summary?.agents || s?.summary?.memories || s?.summary?.wiki_pages || s?.summary?.kb_articles || s?.summary?.learnings);

function Snapshots() {
  const session = useSession();
  const list = useLoad(() => api.get<any[]>('/api/snapshots'), []);
  const [src, setSrc] = useState(session.locationId);
  const [nameV, setName] = useState('');
  const [apply, setApply] = useState<any>(null);
  const [target, setTarget] = useState('');
  const [activate, setActivate] = useState(false);
  const [knowledge, setKnowledge] = useState(false);
  const [lang, setLang] = useState('');
  const importFile = async (file: File) => {
    const text = await file.text();
    let name = file.name.replace(/\.json$/, '');
    try {
      name = JSON.parse(text).name || name;
    } catch {
      /* the server reports bad files */
    }
    const r = await act(() => api.post('/api/snapshots/import', { name, data: text }), 'Snapshot imported');
    if (r) list.reload();
  };
  return (
    <>
      <SnapshotTemplates />
      <p className="muted">A snapshot is a starter pack: websites with blog posts, funnels, forms, calendars, workflows, pipelines, templates, products, custom fields, courses (modules & lessons) and the community group structure of a sub-account, without contacts, course participants or community posts. It lets you set up new clients in seconds.</p>
      <p className="muted">
        <b>Include knowledge</b> also packs what was learned: AI agents with their instructions, their memory and saved notes, the wiki, help articles and a learnings page built from your numbers (best subject lines, lead sources, channels). Ideal for a new country or brand; everything can be translated on apply. Such snapshots contain internal knowledge: do not share them with clients.
      </p>
      <div className="card row" style={{ alignItems: 'flex-end' }} data-tour="snapshots-create">
        <Field label="From sub-account">
          <Select value={src} onChange={setSrc} options={session.locations.map((l) => [l.id, l.name])} />
        </Field>
        <div className="grow">
          <Field label="Name">
            <Input value={nameV} onChange={setName} placeholder="e.g. Contractor website" />
          </Field>
        </div>
        <button className="btn" style={{ marginBottom: 12 }} onClick={() => act(() => api.post('/api/snapshots', { location_id: src, name: nameV, include_knowledge: knowledge }), 'Snapshot erstellt').then(() => (setName(''), list.reload()))}>
          Create snapshot
        </button>
        <div style={{ marginBottom: 12 }}>
          <Check checked={knowledge} onChange={setKnowledge} label="Include knowledge" />
        </div>
        <label className="btn secondary" style={{ marginBottom: 12 }}>
          Import JSON
          <input type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
        </label>
      </div>
      {list.data?.length ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="t">
            <thead>
              <tr>
                <th>Name</th>
                <th>Contents</th>
                <th>Created</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((s) => (
                <tr key={s.id}>
                  <td>
                    <strong>{s.name}</strong>
                    {s.description && <div className="muted small">{s.description}</div>}
                  </td>
                  <td className="small">
                    {s.summary.funnels} websites/funnels ({s.summary.pages} pages) · {s.summary.forms} forms · {s.summary.calendars} calendars · {s.summary.workflows} workflows · {s.summary.pipelines} pipelines · {s.summary.templates} templates
                    {s.summary.blog_posts ? ` · ${s.summary.blog_posts} blog posts` : ''}
                    {s.summary.courses ? ` · ${s.summary.courses} courses (${s.summary.lessons} lessons)` : ''}
                    {s.summary.community_groups ? ` · ${s.summary.community_groups} community groups` : ''}
                    {hasKnowledge(s) && (
                      <div className="muted">
                        Knowledge: {s.summary.agents} AI agents · {s.summary.memories} notes · {s.summary.wiki_pages} wiki pages · {s.summary.kb_articles} help articles{s.summary.learnings ? ' · learnings page' : ''}
                      </div>
                    )}
                  </td>
                  <td className="muted">{dt(s.created_at)}</td>
                  <td className="actions">
                    <button className="btn small" onClick={() => (setApply(s), setTarget(''), setLang(''))}>
                      Apply
                    </button>
                    <a className="btn small secondary" href={`/api/snapshots/${s.id}/download`}>
                      Download
                    </a>
                    <button className="btn small ghost" onClick={() => confirmAsk('Delete snapshot?') && act(() => api.del(`/api/snapshots/${s.id}`)).then(list.reload)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>No snapshots yet. Build a sample client with website & workflows and save it as a template.</Empty>
      )}
      {apply && (
        <Modal
          title={`Apply “${apply.name}”`}
          onClose={() => setApply(null)}
          footer={
            <button
              className="btn"
              disabled={!target}
              onClick={async () => {
                const r = await act(() => api.post(`/api/snapshots/${apply.id}/apply`, { location_id: target, activate_workflows: activate, translate_to: lang }));
                if (r) {
                  const k = hasKnowledge(apply) ? `, ${r.knowledge_agents ?? 0} AI agents, ${r.knowledge_wiki ?? 0} wiki pages${r.translated ? `, ${r.translated} texts translated` : ''}` : '';
                  toast(`Copied: ${r.funnels.length} websites/funnels, ${r.forms.length} forms, ${r.workflows.length} workflows${k}`);
                  setApply(null);
                }
              }}
            >
              Add
            </button>
          }
        >
          <p className="muted">Adds everything as a copy to the sub-account. Existing content stays unchanged.</p>
          <Field label="Target sub-account">
            <Select value={target} onChange={setTarget} placeholder="choose…" options={session.locations.map((l) => [l.id, l.name])} />
          </Field>
          <Check checked={activate} onChange={setActivate} label="Activate workflows right away" />
          {hasKnowledge(apply) && (
            <Field label="Translate knowledge into" hint="Agent instructions, notes, wiki, help articles and learnings, using the target sub-account's AI assistant (uses AI credit). Empty: keep unchanged.">
              <Select value={lang} onChange={setLang} options={[['', '– do not translate –'], ['Englisch', 'Englisch'], ['Französisch', 'Französisch'], ['Spanisch', 'Spanisch'], ['Italienisch', 'Italienisch'], ['Niederländisch', 'Niederländisch'], ['Polnisch', 'Polnisch'], ['Deutsch', 'Deutsch']]} />
            </Field>
          )}
        </Modal>
      )}
    </>
  );
}

function Domains() {
  const data = useLoad(() => api.get('/api/agency/domains'), []);
  if (!data.data) return <Spinner />;
  const { server_ip, agent, domains } = data.data;
  return (
    <>
      <div className="card" data-tour="domains-howto">
        <h2>How to put a client domain online</h2>
        <ol>
          <li>In the client's Funnels & websites → Settings & domain, enter the domain (e.g. <code>example-painter.com</code>).</li>
          <li>
            At your domain provider, set an <strong>A record</strong> to <code>{server_ip || 'the server IP'}</code> for <code>@</code> and <code>www</code>.
          </li>
          <li>Done: within a few minutes the domain agent sets up nginx and the SSL certificate. The status is shown below.</li>
        </ol>
        {!agent && <p style={{ color: 'var(--red)' }}>The domain agent is not set up on this server (PGHL_AGENT_TOKEN missing). Domains must then be added to the proxy by hand.</p>}
      </div>
      <div className="table-wrap" style={{ marginTop: 12 }} data-tour="domains-list">
        <table className="t">
          <thead>
            <tr>
              <th>Domain</th>
              <th>Type</th>
              <th>Client</th>
              <th>Status</th>
              <th>Checked</th>
            </tr>
          </thead>
          <tbody>
            {domains.map((x: any) => (
              <tr key={x.domain}>
                <td>
                  <a href={`https://${x.domain}`} target="_blank" rel="noreferrer">
                    {x.domain}
                  </a>
                  {x.alias && <div className="muted small">+ {x.alias}</div>}
                </td>
                <td>{x.kind === 'app' ? 'Agency app' : 'Website/Funnel'}</td>
                <td>{x.location ?? '–'}</td>
                <td>
                  <DomainBadge status={x} />
                  <div className="muted small">{x.message}</div>
                </td>
                <td className="muted">{x.checked_at ? ago(x.checked_at) : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!domains.length && <Empty>No custom domains yet.</Empty>}
      </div>
      <p>
        <button className="btn small secondary" onClick={() => data.reload()}>
          Refresh
        </button>
      </p>
    </>
  );
}

function BrandingSettings({ locationId, onSaved }: { locationId?: string; onSaved?: () => void }) {
  const session = useSession();
  const url = locationId ? `/api/agency/locations/${locationId}/branding` : '/api/agency/branding';
  const b = useLoad(() => api.get(url), [url]);
  const agency = useLoad(() => (locationId ? api.get('/api/agency/branding') : Promise.resolve(null)), [locationId]);
  const info = useLoad(() => api.get('/api/agency/domains'), []);
  if (!b.data || (locationId && !agency.data)) return <Spinner />;
  const v = b.data;
  const fb = agency.data ?? {};
  const shown = { ...v, name: v.name || fb.name || '', color: v.color || fb.color || '#2563eb', logo_url: v.logo_url || fb.logo_url || '' };
  const set = (p: any) => b.setData({ ...v, ...p });
  // The client's own values over the agency's: what the logins actually see.
  const merged = (locationId ? { ...fb, ...Object.fromEntries(Object.entries(v).filter(([, x]) => x !== '' && x !== undefined && x !== null)) } : v) as Branding;
  return (
    <>
    <div className="row" style={{ alignItems: 'flex-start' }}>
      <div className="card" style={{ flex: '2 1 420px' }} data-tour="branding-form">
        <div className="grid2">
          <Field label={locationId ? 'App name for this client' : 'Name of your agency / app'}>
            <Input value={v.name} onChange={(x) => set({ name: x })} placeholder={fb.name} />
          </Field>
          <Field label="Brand color">
            <input type="color" value={shown.color} onChange={(e) => set({ color: e.target.value })} />
            {locationId && v.color && (
              <button className="btn small secondary" onClick={() => set({ color: '' })}>
                Agency color
              </button>
            )}
          </Field>
        </div>
        <h3 style={{ margin: '4px 0 8px' }}>Logos and favicon</h3>
        <LogoSet v={v as Branding} fb={fb} set={set} client={!!locationId} />
        <MoreFields id="agency-branding-login" label="Login page texts" values={[v.login_title, v.login_text, v.support_email]}>
          <Field label="Login: headline">
            <Input value={v.login_title} onChange={(x) => set({ login_title: x })} placeholder={`Sign in to ${shown.name}`} />
          </Field>
          <Field label="Login: text">
            <Textarea value={v.login_text} onChange={(x) => set({ login_text: x })} rows={2} placeholder="Welcome to your client portal." />
          </Field>
          <Field label="Support email (on the login page)">
            <Input value={v.support_email} onChange={(x) => set({ support_email: x })} />
          </Field>
        </MoreFields>
        <Field
          tour="branding-domain"
          label={locationId ? 'Client login domain (optional)' : 'Own app domain'}
          hint={
            locationId ? (
              <>
                e.g. <code>crm.client.com</code> – A record to <code>{info.data?.server_ip || 'the server IP'}</code>. The login page there shows the client's branding.
              </>
            ) : (
              <>
                e.g. <code>app.your-agency.com</code> – A record to <code>{info.data?.server_ip || 'the server IP'}</code>. Clients then log in there, and links in emails (booking, invoice) use this domain once HTTPS is active.
              </>
            )
          }
        >
          <Input value={v.app_domain} onChange={(x) => set({ app_domain: x })} />
        </Field>
        {v.app_domain && <DomainBadge status={v.app_domain_status} />}
        <p>
          <button
            className="btn"
            onClick={async () => {
              const r = await act(() => api.patch(url, v), 'Branding saved');
              if (r) {
                b.setData(r);
                if (onSaved) onSaved();
                else session.reload();
              }
            }}
          >
            Save
          </button>
        </p>
      </div>
      <div className="card" style={{ flex: '1 1 260px' }} data-tour="branding-preview">
        <h2>Preview</h2>
        <LogoPreview shown={{ ...merged, name: shown.name, color: shown.color }} />
        <p className="muted small">{locationId ? 'This is what this client\'s logins see. Empty fields = your agency branding.' : '“HyperLevel” no longer appears anywhere afterwards, not even for client logins.'}</p>
      </div>
    </div>
    <BrandingLook locationId={locationId} />
    </>
  );
}

function Integrations() {
  const s = useLoad(() => api.get<any>('/api/agency/social'), []);
  const locs = useLoad(() => api.get<any[]>('/api/agency/overview'), []);
  const [url, setUrl] = useState<string | null>(null);
  const [key, setKey] = useState('');
  if (!s.data || !locs.data) return <Spinner />;
  const v = s.data;
  return (
    <div className="row" style={{ alignItems: 'flex-start' }}>
      <div className="card" style={{ flex: '1 1 340px' }} data-tour="integrations-postiz">
        <h2>Postiz (Social Planner) <SignupLink id="postiz" /></h2>
        <p className="muted small">Postiz publishes the posts. Your clients plan in the Social Planner without seeing Postiz.</p>
        <Field label="Address">
          <Input value={url ?? v.url} onChange={setUrl} placeholder="https://postiz.your-domain.com" />
        </Field>
        <Field label="API key" hint="Postiz → Settings → Public API">
          <Input type="password" value={key} onChange={setKey} placeholder={v.key_set ? '•••••••• (saved)' : ''} autoComplete="off" />
        </Field>
        <p>
          <button
            className="btn"
            onClick={async () => {
              const r = await act(() => api.patch('/api/agency/social', { url: url ?? v.url, ...(key ? { api_key: key } : {}) }), 'Connected');
              if (r) (setKey(''), setUrl(null), s.reload());
            }}
          >
            Save & test
          </button>{' '}
          {v.key_set && (v.connected ? <Badge tone="green">connected</Badge> : <Badge tone="red">{v.error || 'unreachable'}</Badge>)}
        </p>
      </div>
      {v.connected && (
        <div className="card" style={{ flex: '2 1 480px' }}>
          <h2>Channels → projects</h2>
          <p className="muted small">A channel can serve several projects (e.g. your X account for the agency and a product). When a client connects a channel themselves, it is assigned automatically.</p>
          {v.channels.length ? (
            <table className="t">
              <tbody>
                {v.channels.map((c: any) => (
                  <tr key={c.id}>
                    <td>
                      <strong>{c.name}</strong> <span className="muted small">{c.identifier}{c.profile ? ` · ${c.profile}` : ''}</span>
                      {!c.supported && <div className="muted small">Scheduling only in Postiz (video/newsletter)</div>}
                    </td>
                    <td style={{ width: 280 }}>
                      <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                        {(c.location_ids ?? []).map((id: string) => (
                          <span key={id} className="social-chip" style={{ padding: '2px 8px' }}>
                            {locs.data!.find((l: any) => l.id === id)?.name ?? id}
                            <button
                              className="btn small ghost"
                              style={{ padding: '0 4px' }}
                              aria-label="Remove assignment"
                              onClick={async () => (await act(() => api.put(`/api/agency/social/channels/${c.id}`, { location_ids: c.location_ids.filter((x: string) => x !== id) }), 'Removed')) && s.reload()}
                            >
                              ✕
                            </button>
                          </span>
                        ))}
                      </div>
                      <Select
                        value=""
                        placeholder="+ Assign project"
                        onChange={async (loc) => {
                          if (loc && (await act(() => api.put(`/api/agency/social/channels/${c.id}`, { location_ids: [...(c.location_ids ?? []), loc] }), 'Assigned'))) s.reload();
                        }}
                        options={locs.data!.filter((l: any) => !(c.location_ids ?? []).includes(l.id)).map((l: any) => [l.id, l.name])}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>No channels connected in Postiz yet.</Empty>
          )}
        </div>
      )}
    </div>
  );
}

export function Agency({ tab = 'projects' }: { tab?: string }) {
  const cloud = !!useAppInfo()?.cloud?.enabled;
  return (
    <>
      <PageHead title="Agency" sub="All projects and clients, templates, domains, white label, API and log in one place">
        <LearnLink label="learn" />
      </PageHead>
      {tab === 'projects' && <AcademyWelcome />}
      <AgencyTabs
        tabs={[
          ['projects', 'Projects'],
          ['contacts', 'Contacts'],
          ['deals', 'Deals'],
          ['tasks', 'Tasks'],
          ['docs', 'Documents'],
          ['clients', 'Clients'],
          ['saas', 'SaaS'],
          ...(cloud ? ([['cloud', 'Cloud']] as [string, string][]) : []),
          ['snapshots', 'Snapshots'],
          ['umzug', 'Migration'],
          ['domains', 'Domains'],
          ['branding', 'White-Label'],
          ['login', 'Sign-in'],
          ['integrations', 'Integrations'],
          ['partner-links', 'Partner-Links'],
          ['api', 'API & MCP'],
          ['mcp-servers', 'MCP servers'],
          ['ai-tools', 'AI tools'],
          ['ai-providers', 'AI providers (BYOK)'],
          ['feedback', 'Bugs & requests'],
          ['audit', 'Audit log'],
          ['system', 'System'],
        ]}
        value={tab}
        onChange={(t) => navigate(`agency/${t}`)}
      />
      <PageSuspense key={tab}>
      {tab === 'projects' && <ProjectsOverview />}
      {tab === 'contacts' && <AllContacts />}
      {tab === 'deals' && <AllDeals />}
      {tab === 'tasks' && <AllTasks />}
      {tab === 'docs' && <AgencyDocs />}
      {tab === 'clients' && (
        <>
          <ResultsBoard />
          <Clients />
          <Slot name="agency.clients" />
        </>
      )}
      {tab === 'saas' && <SaasAdmin />}
      {tab === 'cloud' && cloud && <CloudConsole />}
      {tab === 'snapshots' && <Snapshots />}
      {tab === 'umzug' && <UmzugAssistent embedded />}
      {tab === 'domains' && <Domains />}
      {tab === 'branding' && (
        <>
          <BrandingSettings />
          <Slot name="agency.branding" />
        </>
      )}
      {tab === 'login' && <LoginSettings />}
      {tab === 'integrations' && (
        <AgencyIntegrationsHub>
          <Integrations />
          <OAuthApps />
          <MailAccounts />
          <MailboxAgencyCard />
          <SupabaseMirror />
          <TodoistSync />
          <OpenShortsSetup />
          <ComposioAgencySetup />
          <NangoAgencySetup />
          <CogneeAgencySetup />
        </AgencyIntegrationsHub>
      )}
      {tab === 'partner-links' && <PartnerLinks />}
      {tab === 'api' && <ApiAndMcp />}
      {tab === 'mcp-servers' && <McpServers agency />}
      {tab === 'ai-tools' && <AiTools agency />}
      {tab === 'ai-providers' && <AiConnections agency />}
      {tab === 'feedback' && <AgencyFeedback />}
      {tab === 'audit' && <AuditLog />}
      {tab === 'system' && (
        <>
          <SystemHealth />
          <Slot name="agency.system" />
        </>
      )}
      </PageSuspense>
    </>
  );
}
