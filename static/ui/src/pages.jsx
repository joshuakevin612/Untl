import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { call } from './api';
import { Badge, Button, ExtendForm, RecordCard, RecordExtend, Skeleton, useToast } from './ui';
import { EmptyState, ErrorState, NotFound } from './states';
import { bucketOf, conditionText, fmtDate, relative, todayISO, useAsync } from './util';

const withBucket = (r) => ({ ...r, bucket: r.bucket || bucketOf(r) });

const ORDER = { overdue: 0, due: 1, active: 2, removed: 3 };
const LABELS = { overdue: 'Overdue', due: 'Due', active: 'Active', removed: 'Removed' };
const endsWhen = (c) => (c.type === 'issue' ? `${c.issueKey} is Done` : c.type === 'version' ? `Version ${c.versionId} released` : 'Date only');

export function Board({ ctx, nav }) {
  const toast = useToast();
  const { data, error, reload } = useAsync(() => call('dashboard', { projectKey: ctx.projectKey }), [ctx.projectKey]);
  const [busy, setBusy] = useState('');
  const [checked, setChecked] = useState(null); // { at: Date, flash: bool }
  const items = useMemo(() => (data?.items || []).map(withBucket).sort((a, b) => ORDER[a.bucket] - ORDER[b.bucket] || a.backstopDate.localeCompare(b.backstopDate)), [data]);
  const ready = !!data;

  const seed = async () => {
    setBusy('seed');
    try { await call('seedDemo', { projectKey: ctx.projectKey }); toast('Demo data loaded.'); reload(); } catch (e) { toast(e.message || 'Something went wrong', 'error'); }
    setBusy('');
  };
  const check = async () => {
    if (busy) return;
    setBusy('check');
    const before = items.filter((i) => i.cleanupIssueKey).length;
    const t0 = Date.now();
    try {
      await call('runCheck', { projectKey: ctx.projectKey });
      const fresh = await call('dashboard', { projectKey: ctx.projectKey });
      await new Promise((r) => setTimeout(r, Math.max(0, 800 - (Date.now() - t0)))); // visible work, never a flicker
      const made = fresh.items.filter((i) => i.cleanupIssueKey).length - before;
      toast(made > 0 ? `${made} cleanup ${made === 1 ? 'task' : 'tasks'} created.` : `Checked ${fresh.items.length} decisions. Nothing new.`);
      setChecked({ at: new Date(), flash: true });
      setTimeout(() => setChecked((c) => c && { ...c, flash: false }), 2600);
      reload();
    } catch (e) { toast(e.message || 'Check failed', 'error'); }
    setBusy('');
  };

  if (error) return <ErrorState error={error} onRetry={reload} onHome={() => nav('/')} />;
  return (
    <div className="board page">
      <header className="ix-head">
        <h1 className="board-title">Temporary decisions</h1>
        <button className={`check ${busy === 'check' ? 'busy' : ''} ${checked?.flash ? 'done' : ''}`} onClick={check} aria-live="polite">
          <span className="check-ic" aria-hidden="true">{busy === 'check' ? <i className="spinner" /> : checked?.flash ? '✓' : ''}</span>
          <span>{busy === 'check' ? 'Checking…' : checked?.flash ? 'Checked' : 'Run check'}</span>
        </button>
      </header>
      {checked && <p className="last-checked subtle">Last checked {checked.at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p>}

      {!ready ? <div className="skel" style={{ height: 220, marginTop: 40 }} aria-busy="true" /> : items.length === 0 ? (
        <EmptyState title="Nothing yet" body="Add one from any issue." action={<Button kind="primary" busy={busy === 'seed'} onClick={seed}>Load demo data</Button>} />
      ) : (
        <table className="tbl">
          <thead><tr><th>Decision</th><th>Status</th><th>Ends when</th><th className="r">Backstop date</th></tr></thead>
          <tbody>
            {items.map((r, i) => (
              <tr key={r.id} className={r.bucket} style={{ '--i': i }} tabIndex={0} onClick={() => nav('/record/' + r.id)} onKeyDown={(e) => e.key === 'Enter' && nav('/record/' + r.id)}>
                <td className="t-title">{r.description}</td>
                <td className="t-status">{LABELS[r.bucket]}</td>
                <td className="t-end">{endsWhen(r.condition)}</td>
                <td className="r num">{fmtDate(r.backstopDate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {ready && (
        <aside className="rovo-note" aria-label="Rovo agent status">
          <span className="rovo-tag">Rovo agent</span>
          <p>Built and wired to this board's data, but not enabled yet. Rovo chat needs a paid Atlassian plan we don't have yet.</p>
        </aside>
      )}
    </div>
  );
}

export function RecordPage({ id, nav }) {
  const { data, error, loading, reload } = useAsync(() => call('get', { id }), [id]);
  if (error) return error.kind === 'notfound' ? <NotFound what="record" onHome={() => nav('/')} /> : <ErrorState error={error} onRetry={reload} onHome={() => nav('/')} />;
  if (loading && !data) return <div className="page"><Skeleton lines={2} h={120} /></div>;
  const r = withBucket(data);
  const events = [
    { at: r.createdAt, t: 'Recorded', d: `Ends when ${conditionText(r.condition)}. Backstop ${fmtDate(r.extensions[0]?.from || r.backstopDate)}.`, tone: '' },
    ...r.extensions.map((e) => ({ at: e.at, t: 'Extended', d: `${fmtDate(e.from)} → ${fmtDate(e.to)}. “${e.reason}”`, tone: 'warn' })),
    ...(r.cleanupIssueKey ? [{ at: null, t: r.triggerReason === 'condition' ? 'End condition met' : 'Backstop date passed', d: `Cleanup task ${r.cleanupIssueKey} created, linked and assigned.`, tone: 'ok' }] : []),
  ];
  return (
    <div className="page stack">
      <button className="textbtn back" onClick={() => nav('/board')}><span aria-hidden="true">←</span> Board</button>
      <header className="rec-head">
        <p className="t-label lamp"><span className="mono">{r.sourceIssueKey}</span></p>
        <h1 className="t-heading rec-title">{r.description}</h1>
        <dl className="facts">
          <div><dt className="t-label">Status</dt><dd><Badge bucket={r.bucket} /></dd></div>
          <div><dt className="t-label">Ends when</dt><dd>{conditionText(r.condition)}</dd></div>
          <div><dt className="t-label">Backstop</dt><dd>{fmtDate(r.backstopDate)} <span className="subtle">· {r.bucket === 'removed' ? 'done' : relative(r)}</span></dd></div>
          {r.cleanupIssueKey && <div><dt className="t-label">Cleanup task</dt><dd className="mono">{r.cleanupIssueKey}</dd></div>}
        </dl>
      </header>
      {r.needsReview && <div className="notice warn">The blocker was reopened after it was met. Review this decision.</div>}
      {r.conditionBroken && <div className="notice danger">The end condition is broken: the issue or version no longer exists.</div>}
      <RecordExtend r={r} onExtended={reload} />
      <section className="stack-sm"><h3 className="t-label">History</h3>
        <div className="timeline">
          {events.map((e, i) => (
            <div key={i} className={`tl-item ${e.tone}`} style={{ animationDelay: `${i * 60}ms` }}>
              <div><b>{e.t}</b>{e.at && <span className="subtle"> · {fmtDate(e.at)}</span>}</div><div className="muted">{e.d}</div>
            </div>
          ))}
        </div>
      </section>
      <p className="subtle">Removed means the cleanup task is Done.</p>
    </div>
  );
}

const TYPES = [['issue', 'Issue is Done'], ['version', 'Version released'], ['date', 'Date only']];

export function IssuePanel({ ctx }) {
  const toast = useToast();
  const { data, error, loading, reload } = useAsync(() => call('forIssue', { issueKey: ctx.issueKey }), [ctx.issueKey]);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ description: '', type: 'issue', ref: '', backstopDate: '', owner: '' });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const bad = {
    description: !f.description.trim() && 'Describe what is temporary.',
    ref: f.type !== 'date' && !f.ref.trim() && (f.type === 'issue' ? 'Enter the issue key, e.g. PAY-120.' : 'Enter the version id.'),
    backstopDate: (!f.backstopDate || f.backstopDate <= todayISO()) && 'Pick a backstop date in the future.',
  };
  const save = async (e) => {
    e.preventDefault(); setTouched(true); setErr('');
    if (bad.description || bad.ref || bad.backstopDate) return;
    setBusy(true);
    const condition = f.type === 'issue' ? { type: 'issue', issueKey: f.ref.trim().toUpperCase() } : f.type === 'version' ? { type: 'version', versionId: f.ref.trim() } : { type: 'date' };
    try {
      await call('create', { sourceIssueKey: ctx.issueKey, projectKey: ctx.projectKey, description: f.description, ownerAccountId: f.owner.trim() || ctx.accountId, condition, backstopDate: f.backstopDate });
      toast('Recorded'); setF({ description: '', type: 'issue', ref: '', backstopDate: '', owner: '' }); setTouched(false); setOpen(false); reload();
    } catch (e2) { setErr(e2.message); }
    setBusy(false);
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="page stack">
      <div className="row between"><h3>Temporary decisions</h3>{!open && <Button kind="primary" onClick={() => setOpen(true)}>Add</Button>}</div>
      <div className={`expand ${open ? 'open' : ''}`}><div>
        <form className="card stack-sm" onSubmit={save} noValidate>
          <div className="field"><label htmlFor="d">What is temporary?</label><input id="d" className="input" value={f.description} onChange={set('description')} aria-invalid={touched && !!bad.description} placeholder="e.g. Keep the old payment API on" />{touched && bad.description && <span className="field-err">{bad.description}</span>}</div>
          <div className="field"><label>It ends when</label><div className="seg" role="group">{TYPES.map(([k, l]) => <button type="button" key={k} aria-pressed={f.type === k} onClick={() => setF({ ...f, type: k, ref: '' })}>{l}</button>)}</div></div>
          {f.type !== 'date' && <div className="field"><label htmlFor="r">{f.type === 'issue' ? 'Issue key' : 'Version id'}</label><input id="r" className="input" value={f.ref} onChange={set('ref')} aria-invalid={touched && !!bad.ref} placeholder={f.type === 'issue' ? 'PAY-120' : '10004'} />{touched && bad.ref && <span className="field-err">{bad.ref}</span>}</div>}
          <div className="field"><label htmlFor="b">Backstop date</label><input id="b" type="date" className="input" min={todayISO()} value={f.backstopDate} onChange={set('backstopDate')} aria-invalid={touched && !!bad.backstopDate} />{touched && bad.backstopDate && <span className="field-err">{bad.backstopDate}</span>}</div>
          <div className="field"><label htmlFor="o">Owner account id <span className="subtle">(optional, defaults to you)</span></label><input id="o" className="input mono" value={f.owner} onChange={set('owner')} /></div>
          {err && <div className="notice danger" role="alert">{err}</div>}
          <div className="row"><Button kind="primary" type="submit" busy={busy}>Record</Button><Button kind="ghost" type="button" onClick={() => setOpen(false)}>Cancel</Button></div>
        </form>
      </div></div>
      {error ? <ErrorState error={error} onRetry={reload} /> : loading && !data ? <Skeleton lines={2} /> : data.length === 0 ? (
        <EmptyState title="Nothing temporary here" body="If this issue is a workaround, record what ends it so it can't be forgotten." />
      ) : (
        <div className="stack-sm stagger">{data.map(withBucket).map((r, i) => <div key={r.id} style={{ '--i': i }}><RecordCard r={r} compact onExtended={reload} /></div>)}</div>
      )}
    </div>
  );
}
