import { useEffect, useRef, useState } from 'react';
import { Icon } from '../icons';
import { api, dt } from '../api';
import { Badge, Check, Empty, Field, Input, Link, Modal, Select, Spinner, Stat, Textarea, act, confirmAsk, toast, useLoad } from '../ui';
import { Callout, Item, Panel } from './CreatorKit';
import { Tl, dur, useCanSettings } from './CallsKit';
import { phoneDial, usePhone } from './Phone';
import { TagChips } from '../tag-chip';
import { Slot } from '../slots';
import { SortableGrid } from '../sortable/Sortable';

/**
 * Power-Dialer: call lists from a smart list or tags, one contact after the other. The server decides whether somebody may be called
 * ("Nicht stören", consent, calling hours, holidays, number of attempts), so the rules hold for the browser phone and for click-to-call alike.
 * Outcome codes, notes, callbacks (as a task for the person), voicemail drop and a pause between contacts. Docs: docs/telephony.md.
 */

const DAYS: [string, string][] = [
  ['mon', 'Mon'],
  ['tue', 'Tue'],
  ['wed', 'Wed'],
  ['thu', 'Thu'],
  ['fri', 'Fri'],
  ['sat', 'Sat'],
  ['sun', 'Sun'],
];
const KIND_LABEL: Record<string, string> = { retry: 'try again later', callback: 'call back agreed', final: 'done' };

// --- settings -----------------------------------------------------------------------------------------------------------------

function SettingsDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const data = useLoad(() => api.get('/api/dialer/settings'), []);
  const [s, setS] = useState<any>(null);
  useEffect(() => {
    if (data.data && !s) setS(JSON.parse(JSON.stringify(data.data.settings)));
  }, [data.data]);
  if (!data.data || !s) return <Modal title="Calling hours and rules" onClose={onClose}><Spinner /></Modal>;
  const set = (p: any) => setS({ ...s, ...p });
  const setDisp = (i: number, p: any) => set({ dispositions: s.dispositions.map((d: any, j: number) => (j === i ? { ...d, ...p } : d)) });
  const save = async () => {
    if (await act(() => api.put('/api/dialer/settings', s), 'Saved')) {
      onSaved();
      onClose();
    }
  };
  return (
    <Modal
      title="Calling hours and rules"
      wide
      onClose={onClose}
      footer={
        <button className="btn" onClick={save}>
          Save
        </button>
      }
    >
      <p className="muted small">The dialer only calls when every rule below is met. The check runs on the server, so a direct click on Call cannot get around it. Time zone: {data.data.timezone}.</p>
      <h4 style={{ margin: '8px 0' }}>Calling hours</h4>
      <div className="cr-line" style={{ marginBottom: 8 }}>
        {DAYS.map(([k, l]) => (
          <Check key={k} checked={s.days.includes(k)} onChange={(on) => set({ days: on ? [...s.days, k] : s.days.filter((x: string) => x !== k) })} label={l} />
        ))}
      </div>
      <div className="cr-form-row">
        <Field label="from">
          <Input type="time" value={s.from} onChange={(v) => set({ from: v })} />
        </Field>
        <Field label="to">
          <Input type="time" value={s.to} onChange={(v) => set({ to: v })} />
        </Field>
      </div>
      <Check checked={s.skip_holidays} onChange={(v) => set({ skip_holidays: v })} label="No calls on public holidays" />
      {s.skip_holidays && (
        <Field label="State">
          <Select value={s.holiday_state} onChange={(v) => set({ holiday_state: v })} placeholder="national holidays only" options={data.data.states.map((x: any) => [x.code, x.name])} />
        </Field>
      )}
      <h4 style={{ margin: '14px 0 8px' }}>Consent</h4>
      <Field label="Who may be called?" hint={data.data.consent_module ? 'The consent module is on.' : 'The consent module is off: only Do not disturb counts.'}>
        <Select value={s.consent_policy} onChange={(v) => set({ consent_policy: v })} options={[['ledger', "By the account's consent rule (ledger)"], ['strict', 'Strict: only with confirmed phone consent']]} />
      </Field>
      <h4 style={{ margin: '14px 0 8px' }}>Attempts</h4>
      <div className="cr-form-row">
        <Field label="Max attempts per contact">
          <Input type="number" min={1} max={20} value={s.max_attempts} onChange={(v) => set({ max_attempts: Number(v) })} />
        </Field>
        <Field label="Wait before next attempt (minutes)">
          <Input type="number" min={5} max={10080} value={s.retry_minutes} onChange={(v) => set({ retry_minutes: Number(v) })} />
        </Field>
        <Field label="Pause after a call (seconds)" hint="Time for notes before the next contact comes up.">
          <Input type="number" min={0} max={300} value={s.wrap_seconds} onChange={(v) => set({ wrap_seconds: Number(v) })} />
        </Field>
      </div>
      <h4 style={{ margin: '14px 0 8px' }}>Outcomes</h4>
      <div className="cr-lines">
        {s.dispositions.map((d: any, i: number) => (
          <div className="cr-line" key={d.key}>
            <div className="grow">
              <Input value={d.label} onChange={(v) => setDisp(i, { label: v })} aria-label={`Label ${d.key}`} />
            </div>
            <Select value={d.kind} onChange={(v) => setDisp(i, { kind: v })} options={Object.entries(KIND_LABEL)} />
            <Check checked={d.positive} onChange={(v) => setDisp(i, { positive: v })} label="Success" />
            <Check checked={d.dnd} onChange={(v) => setDisp(i, { dnd: v })} label="Do not call" />
          </div>
        ))}
      </div>
      <p className="muted small">Do not call revokes the contact's phone consent and stops every open entry. At least one outcome must mean that.</p>
    </Modal>
  );
}

// --- create a list ---------------------------------------------------------------------------------------------------------------

function ListDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (l: any) => void }) {
  const smart = useLoad(() => api.get<any[]>('/api/smart-lists').catch(() => []), []);
  const tags = useLoad(() => api.get<any[]>('/api/tags').catch(() => []), []);
  const drops = useLoad(() => api.get('/api/telephony/audio?kind=drop').catch(() => ({ audio: [] })), []);
  const [f, setF] = useState({ name: '', source: 'smart_list', smart_list_id: '', tag: '', drop_id: '', notes: '' });
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  const create = async () => {
    const body: any = { name: f.name, source: f.source, notes: f.notes, ...(f.drop_id ? { drop_id: f.drop_id } : {}) };
    if (f.source === 'smart_list') body.smart_list_id = f.smart_list_id;
    else body.tags = [f.tag];
    const r = await act(() => api.post('/api/dialer/lists', body));
    if (r) {
      toast(`${r.sync.total} contacts in the list${r.sync.no_phone ? ` (${r.sync.no_phone} without a phone number left out)` : ''}`);
      onCreated(r);
      onClose();
    }
  };
  const ok = f.name.trim() && (f.source === 'smart_list' ? f.smart_list_id : f.tag);
  return (
    <Modal
      title="New call list"
      onClose={onClose}
      footer={
        <button className="btn" disabled={!ok} onClick={create}>
          Create list
        </button>
      }
    >
      <Field label="Name">
        <Input value={f.name} onChange={(v) => set({ name: v })} maxLength={100} placeholder="e.g. Hayward auto shops" />
      </Field>
      <Field label="Where do the contacts come from?">
        <Select value={f.source} onChange={(v) => set({ source: v })} options={[['smart_list', 'From a smart list'], ['tags', 'From a tag']]} />
      </Field>
      {f.source === 'smart_list' ? (
        <Field label="Smart List" hint="Only contacts with a phone number go in. Contacts that may not be called are marked as you go.">
          <Select value={f.smart_list_id} onChange={(v) => set({ smart_list_id: v })} placeholder="choose" options={(smart.data ?? []).map((x) => [x.id, x.name])} />
        </Field>
      ) : (
        <Field label="Tag">
          <Select value={f.tag} onChange={(v) => set({ tag: v })} placeholder="choose" options={(tags.data ?? []).map((x) => x.name)} />
        </Field>
      )}
      <Field label="Voicemail message (optional)" hint="A recording the dialer plays on an answering machine. Add one under Phone menu → Audio as a voicemail drop.">
        <Select value={f.drop_id} onChange={(v) => set({ drop_id: v })} placeholder="none" options={(drops.data?.audio ?? []).map((a: any) => [a.id, a.name])} />
      </Field>
      <Field label="List note (optional)">
        <Textarea value={f.notes} onChange={(v) => set({ notes: v })} rows={2} maxLength={2000} />
      </Field>
    </Modal>
  );
}

// --- working a list ---------------------------------------------------------------------------------------------------------------

function Session({ list, onBack }: { list: any; onBack: () => void }) {
  const settings = useLoad(() => api.get('/api/dialer/settings'), []);
  const colleagues = useLoad(() => api.get<any[]>('/api/phone/colleagues').catch(() => []), []);
  const phone = usePhone();
  const [state, setState] = useState<any>(null);
  const [callId, setCallId] = useState('');
  const [note, setNote] = useState('');
  const [cb, setCb] = useState({ at: '', user: '' });
  const [auto, setAuto] = useState(true);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const item = state?.item;
  const dispositions: any[] = settings.data?.settings.dispositions ?? [];
  const dialed = !!callId || (!!item && phone.call?.contactId === item.contact.id);

  // The call the browser phone has right now belongs to this entry: remember its id (needed for the voicemail drop).
  useEffect(() => {
    const pc = phone.call;
    if (item && pc && pc.contactId === item.contact.id && pc.callId) setCallId(pc.callId);
  }, [phone.call?.callId, phone.call?.contactId, item?.id]);
  useEffect(() => () => clearInterval(timer.current), []);

  const next = async () => {
    clearInterval(timer.current);
    setWait(0);
    setBusy(true);
    const r = await act(() => api.post(`/api/dialer/lists/${list.id}/next`, {}));
    setBusy(false);
    if (!r) return;
    setState(r);
    setCallId('');
    setNote('');
    setCb({ at: '', user: '' });
  };
  useEffect(() => {
    void next();
  }, [list.id]);

  const call = async () => {
    if (!item) return;
    setBusy(true);
    const c = item.contact;
    // The server checks again whether this contact may be called now; a "no" comes back as the reason.
    const check = await act(() => api.post(`/api/dialer/items/${item.id}/dial`));
    if (!check) return setBusy(false);
    if (phone.status === 'ready') {
      await phoneDial(c.phone, { contactId: c.id, name: c.name, dialerItem: item.id });
    } else {
      const r = await act(() => api.post('/api/calls', { contact_id: c.id, dialer_item_id: item.id }));
      if (r) {
        setCallId(r.id);
        toast('Your phone will ring. Pick up and the call connects.');
      }
    }
    setBusy(false);
  };

  const dispose = async (d: any) => {
    if (d.kind === 'callback' && !cb.at) return toast('Pick a date and time for the call back.');
    if (d.dnd && !confirmAsk(`${item.contact.name} will not be called again (consent is revoked). Continue?`)) return;
    setBusy(true);
    const r = await act(() => api.post(`/api/dialer/items/${item.id}/disposition`, { code: d.key, note, call_id: callId || undefined, ...(d.kind === 'callback' ? { callback_at: new Date(cb.at).toISOString(), callback_user: cb.user || undefined } : {}) }), `Saved: ${d.label}`);
    setBusy(false);
    if (!r) return;
    setState({ ...state, item: null, counts: r.counts, finished: true });
    if (auto) {
      const secs = settings.data?.settings.wrap_seconds ?? 10;
      if (secs <= 0) return void next();
      setWait(secs);
      let left = secs;
      timer.current = setInterval(() => {
        left -= 1;
        setWait(left);
        if (left <= 0) {
          clearInterval(timer.current);
          void next();
        }
      }, 1000);
    }
  };

  const drop = async () => {
    if (!callId) return;
    setBusy(true);
    const r = await act(() => api.post(`/api/dialer/calls/${callId}/drop`, {}), 'Playing the message. The call ends after it.');
    setBusy(false);
    if (r) {
      setState({ ...state, item: null, finished: true });
      if (auto) setTimeout(() => void next(), (settings.data?.settings.wrap_seconds ?? 10) * 1000);
    }
  };

  const w = settings.data?.window;
  const counts = state?.counts ?? list.counts;
  return (
    <>
      <div className="tl-bar">
        <button className="btn secondary" onClick={onBack}>
          ← All lists
        </button>
        <h2 style={{ margin: 0 }} className="grow">
          {list.name}
        </h2>
        {w && <span className={`tl-window ${w.open ? 'open' : 'closed'}`}>{w.open ? 'Calling hours open' : w.reason}</span>}
        <Check checked={auto} onChange={setAuto} label="Auto next" tour="dialer-auto" />
      </div>
      <SortableGrid id="calls-dialer.stats" className="stats" style={{ marginBottom: 14 }}>
        <Stat label="Open" value={counts.pending} />
        <Stat label="Call backs" value={counts.callback} />
        <Stat label="Done" value={counts.done} sub={`of ${counts.total}`} />
        <Stat label="Blocked" value={counts.blocked} sub="Do not disturb or no consent" />
      </SortableGrid>
      {!state ? (
        <Spinner />
      ) : item ? (
        <div className="cr-panels two">
          <Panel title="Current contact" tour="dialer-contact">
            <div className="tl-stage">
              <div className="tl-contact">
                <h3>{item.contact.name}</h3>
                <div className="muted">{[item.contact.company, item.contact.city].filter(Boolean).join(' · ')}</div>
                <p style={{ margin: '8px 0 0' }}>
                  <strong className="tl-num">{item.contact.phone}</strong> {item.contact.email && <span className="muted small">{item.contact.email}</span>}
                </p>
                {item.contact.tags?.length > 0 && (
                  <div className="tl-tags" style={{ marginTop: 8 }}>
                    <TagChips tags={item.contact.tags} />
                  </div>
                )}
                <div className="muted small">
                  Attempt {item.attempts + 1} of {item.max_attempts}
                  {item.next_at && ` · call back due ${dt(item.next_at)}`}
                </div>
              </div>
              <div className="actions">
                <button className="btn" disabled={busy} onClick={call} data-tour="dialer-call">
                  <Icon name="phone" size={16} /> Call
                </button>
                <button
                  className="btn secondary"
                  disabled={busy}
                  onClick={async () => {
                    await act(() => api.post(`/api/dialer/items/${item.id}/skip`));
                    void next();
                  }}
                >
                  Skip
                </button>
                <Link to={`contacts/${item.contact.id}`} className="btn secondary">
                  Open contact
                </Link>
                {dialed && list.drop_id && (
                  <button className="btn secondary" disabled={busy || !callId} onClick={drop} title="Plays your recorded message, then hangs up" data-tour="dialer-drop">
                    <Icon name="voicemail" size={16} /> Voicemail: play message
                  </button>
                )}
              </div>
              {item.notes.length > 0 && (
                <div>
                  <h4 style={{ margin: '4px 0 6px' }}>Recent notes</h4>
                  {item.notes.map((n: any, i: number) => (
                    <p key={i} className="small" style={{ margin: '0 0 6px', overflowWrap: 'anywhere' }}>
                      <span className="muted">{dt(n.created_at)}</span> {n.body}
                    </p>
                  ))}
                </div>
              )}
              {item.calls.length > 0 && (
                <p className="muted small" style={{ margin: 0 }}>
                  Earlier calls: {item.calls.map((c: any) => `${dt(c.started_at)} ${c.direction === 'in' ? '←' : '→'} ${c.status}${c.duration ? ` (${dur(c.duration)})` : ''}`).join(' · ')}
                </p>
              )}
            </div>
          </Panel>
          <Panel title="Outcome" sub="How did the call go? The outcome ends this attempt and brings up the next contact." tour="dialer-dispo">
            <Field label="Note (saved on the contact)">
              <Textarea value={note} onChange={setNote} rows={3} maxLength={4000} />
            </Field>
            <div className="cr-form-row">
              <Field label="Call back at (only for Call back)">
                <Input type="datetime-local" value={cb.at} onChange={(v) => setCb({ ...cb, at: v })} />
              </Field>
              <Field label="Call back by">
                <Select value={cb.user} onChange={(v) => setCb({ ...cb, user: v })} placeholder="me" options={(colleagues.data ?? []).map((u) => [u.id, u.name])} />
              </Field>
            </div>
            <div className="tl-dispo">
              {dispositions.map((d) => (
                <button key={d.key} className={`btn ${d.positive ? '' : 'secondary'}${d.dnd ? ' danger' : ''}`} disabled={busy} onClick={() => dispose(d)}>
                  {d.label}
                </button>
              ))}
            </div>
          </Panel>
        </div>
      ) : null}
      {item && <Slot name="call.panel" contactId={item.contact.id} listId={list.id} />}
      {!state || item ? null : (
        <Panel title={state.finished ? 'Saved' : state.done ? 'List done' : state.paused || state.waiting ? 'Not possible right now' : 'No contact'}>
          {state.finished && (wait > 0 ? <p>Next contact in {wait} seconds…</p> : <p>The outcome is saved.</p>)}
          {state.reason && !state.finished && <p>{state.reason}</p>}
          {state.next_window && <p className="muted">Resumes at {dt(state.next_window)}.</p>}
          <div className="actions">
            <button className="btn" disabled={busy} onClick={() => void next()}>
              {state.finished ? 'Next now' : 'Try again'}
            </button>
            {wait > 0 && (
              <button className="btn secondary" onClick={() => (clearInterval(timer.current), setWait(0))}>
                Pause
              </button>
            )}
          </div>
        </Panel>
      )}
    </>
  );
}

// --- overview ---------------------------------------------------------------------------------------------------------------------

export function CallsDialer() {
  const can = useCanSettings();
  const lists = useLoad(() => api.get<any[]>('/api/dialer/lists'), []);
  const callbacks = useLoad(() => api.get<any[]>('/api/dialer/callbacks?mine=1'), []);
  const stats = useLoad(() => api.get('/api/dialer/stats?days=7'), []);
  const [open, setOpen] = useState<any>(null);
  const [creating, setCreating] = useState(false);
  const [rules, setRules] = useState(false);
  if (!lists.data) return lists.error ? <Empty>{lists.error}</Empty> : <Spinner />;
  if (open)
    return (
      <Tl name="dialer">
        <Session
          list={open}
          onBack={() => {
            setOpen(null);
            void lists.reload();
            void callbacks.reload();
            void stats.reload();
          }}
        />
      </Tl>
    );
  const st = stats.data;
  return (
    <Tl name="dialer">
      {st && (
        <SortableGrid id="calls-dialer.stats-2" className="stats" style={{ marginBottom: 14 }}>
          <Stat label={`Calls (${st.days} days)`} value={st.calls} sub={`${st.answered} answered`} />
          <Stat label="Wins" value={st.positive} sub={st.dispositions.map((d: any) => `${d.label} ${d.n}`).slice(0, 3).join(' · ') || undefined} />
          <Stat label="Talk time" value={dur(st.talk_seconds)} />
        </SortableGrid>
      )}
      <div className="cr-panels">
        <Panel
          title="Call lists"
          sub="One contact after another: call, log the outcome, next. Anyone who may not be called is skipped."
          wide
          tour="dialer-lists"
          actions={
            <>
              {can && (
                <button className="btn secondary" onClick={() => setRules(true)}>
                  <Icon name="settings" size={14} /> Hours and rules
                </button>
              )}
              <button className="btn" onClick={() => setCreating(true)} data-tour="dialer-new">
                <Icon name="plus" size={14} /> New list
              </button>
            </>
          }
        >
          {lists.data.length ? (
            <div className="cr-list">
              {lists.data.map((l) => (
                <Item
                  key={l.id}
                  onClick={() => setOpen(l)}
                  side={
                    <>
                      {l.status === 'paused' && <Badge tone="yellow">paused</Badge>}
                      {l.counts.callback > 0 && <Badge tone="blue">{l.counts.callback} call back{l.counts.callback > 1 ? 's' : ''}</Badge>}
                      {l.counts.blocked > 0 && <Badge>{l.counts.blocked} blocked</Badge>}
                      <button
                        className="icon-btn"
                        aria-label={l.status === 'paused' ? 'Resume list' : 'Pause list'}
                        title={l.status === 'paused' ? 'Resume' : 'Pause'}
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (await act(() => api.patch(`/api/dialer/lists/${l.id}`, { status: l.status === 'paused' ? 'active' : 'paused' }))) void lists.reload();
                        }}
                      >
                        <Icon name={l.status === 'paused' ? 'play' : 'pause'} size={16} />
                      </button>
                      <button
                        className="icon-btn"
                        aria-label="Reload contacts"
                        title="Pull new contacts from the source and recheck blocked ones"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const r = await act(() => api.post(`/api/dialer/lists/${l.id}/sync`));
                          if (r) {
                            toast(`${r.added} new, ${r.released} released`);
                            void lists.reload();
                          }
                        }}
                      >
                        <Icon name="refresh" size={16} />
                      </button>
                      <button
                        className="icon-btn"
                        aria-label={`Delete ${l.name}`}
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (confirmAsk(`Delete list ${l.name}? Open call back tasks go with it.`) && (await act(() => api.del(`/api/dialer/lists/${l.id}`), 'Deleted'))) void lists.reload();
                        }}
                      >
                        <Icon name="trash" size={16} />
                      </button>
                    </>
                  }
                >
                  <strong>{l.name}</strong>
                  <div className="cr-sub">
                    {l.source === 'smart_list' ? `Smart list ${l.smart_list_name}` : `Tag ${l.tags.join(', ')}`} · {l.counts.pending} open · {l.counts.done}/{l.counts.total} done
                  </div>
                </Item>
              ))}
            </div>
          ) : (
            <Empty>No call list yet. Create one from a smart list or a tag.</Empty>
          )}
        </Panel>
        <Panel title="My call backs" sub="Agreed call backs that are yours or not assigned to anyone." tour="dialer-callbacks">
          {callbacks.data?.length ? (
            <div className="cr-list">
              {callbacks.data.map((c) => (
                <Item
                  key={c.id}
                  tone={c.due ? 'warn' : undefined}
                  onClick={() => {
                    const l = lists.data!.find((x) => x.id === c.list_id);
                    if (l) setOpen(l);
                  }}
                  side={<Badge tone={c.due ? 'yellow' : 'gray'}>{c.due ? 'due' : dt(c.due_at)}</Badge>}
                >
                  <strong>{c.name}</strong>
                  <div className="cr-sub">
                    {c.phone} · {c.list_name}
                    {c.note && ` · ${c.note}`}
                  </div>
                </Item>
              ))}
            </div>
          ) : (
            <p className="muted">No open call backs.</p>
          )}
        </Panel>
        <Callout>
          The dialer respects Do not disturb, the contact's consent, your calling hours and holidays. Check your lists against the National Do Not Call Registry and TCPA rules. This is not legal advice.
        </Callout>
      </div>
      {creating && <ListDialog onClose={() => setCreating(false)} onCreated={(l) => (void lists.reload(), setOpen(l))} />}
      {rules && <SettingsDialog onClose={() => setRules(false)} onSaved={() => void lists.reload()} />}
    </Tl>
  );
}
