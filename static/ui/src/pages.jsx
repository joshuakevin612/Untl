import React, { useMemo, useState } from 'react';
import { call } from './api';
import { Badge, Button, CountUp, RecordExtend, RecordCard, RecordRow, Skeleton, Tabs, useToast } from './ui';
import { EmptyState, ErrorState, NotFound } from './states';
import { bucketOf, conditionText, fmtDate, relative, todayISO, useAsync } from './util';

const withBucket = (r) => ({ ...r, bucket: r.bucket || bucketOf(r) });

const FILTERS = [['all', 'All'], ['overdue', 'Overdue'], ['due', 'Due'], ['active', 'Active'], ['removed', 'Removed']];

const summary = (items) => {
  const n = (k) => items.filter((i) => i.bucket === k).length;
  if (!items.length) return 'Nothing recorded yet.';
  const parts = [`${items.length} recorded`];
  if (n('overdue')) parts.push(`${n('overdue')} past the backstop date`);
  if (n('due')) parts.push(`${n('due')} ready for cleanup`);
  return parts.join(' · ');
};

export function Board({ ctx, nav, query }) {
  const toast = useToast();
  const { data, error, loading, reload } = useAsync(() => call('dashboard', { projectKey: ctx.projectKey }), [ctx.projectKey]);
  const [filter, setFilter] = useState(FILTERS.some(([k]) => k === query.f) ? query.f : 'all');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState('');
  const run = async (name, done) => {
    setBusy(name);
    try { await call(name, { projectKey: ctx.projectKey }); toast(done); reload(); } catch (e) { toast(e.message || 'Something went wrong', 'error'); }
    setBusy('');
  };
  const items = useMemo(() => (data?.items || []).map(withBucket), [data]);
  const shown = items.filter((i) => (filter === 'all' || i.bucket === filter) && (i.description + i.sourceIssueKey).toLowerCase().includes(q.toLowerCase()));
  const count = (k) => (k === 'all' ? items.length : items.filter((i) => i.bucket === k).length);
  const extended = (data?.mostExtended || []).map(withBucket);
  const ready = !!data;

  if (error) return <ErrorState error={error} onRetry={reload} onHome={() => nav('/')} />;
  return (
    <div className="board page">
      <header className="board-head">
        <div>
          <h1 className="board-title">Temporary decisions</h1>
          <p className="board-sub muted">{ready ? summary(items) : 'Loading…'}</p>
        </div>
        <div className="row">
          <Button kind="ghost" busy={busy === 'runCheck'} onClick={() => run('runCheck', 'Daily check complete.')}>Run daily check</Button>
          <Button kind="primary" busy={busy === 'seedDemo'} onClick={() => run('seedDemo', 'Demo data loaded. Close the demo blocker to watch it trigger.')}>Load demo data</Button>
        </div>
      </header>

      <div className="toolbar">
        <Tabs label="Filter" value={filter} onChange={setFilter} items={FILTERS.map(([id, label]) => ({ id, label, count: ready ? count(id) : undefined }))} />
        <label className="search"><span className="sr">Search</span><input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </div>
      {ready && shown.length > 0 && <div className="cols" aria-hidden="true"><span>Decision</span><span>Status</span><span>Backstop date</span><span /></div>}

      {!ready ? (
        <div className="list" aria-busy="true">{[0, 1, 2, 3].map((i) => <div key={i} className="row-item skeleton" style={{ '--i': i }}><div className="skel" style={{ height: 14, width: `${60 - i * 8}%` }} /><div className="skel" style={{ height: 10, width: '32%', marginTop: 10 }} /></div>)}</div>
      ) : shown.length === 0 ? (
        <EmptyState title={items.length ? 'Nothing matches' : 'No temporary decisions yet'} body={items.length ? 'Try a different filter or search.' : 'Records you add from an issue panel appear here.'} action={items.length ? <Button onClick={() => { setFilter('all'); setQ(''); }}>Clear filters</Button> : <Button kind="primary" busy={busy === 'seedDemo'} onClick={() => run('seedDemo', 'Demo data loaded.')}>Load demo data</Button>} />
      ) : (
        <div className="list" key={filter + q}>
          {shown.map((r, i) => <RecordRow key={r.id} r={r} index={i} onOpen={() => nav('/record/' + r.id)} onExtended={reload} />)}
        </div>
      )}

      {ready && extended.length > 0 && filter === 'all' && !q && (
        <section className="most">
          <p className="t-label">Most extended</p>
          {extended.map((r) => (
            <button key={r.id} className="most-row" onClick={() => nav('/record/' + r.id)}>
              <span><span className="mono">{r.sourceIssueKey}</span><i className="sep" />{r.description}</span>
              <span className="subtle num">Extended {r.extensions.length}×</span>
            </button>
          ))}
        </section>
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
      <section className="stack-sm"><h3>History</h3>
        <div className="timeline">
          {events.map((e, i) => (
            <div key={i} className={`tl-item ${e.tone}`} style={{ animationDelay: `${i * 60}ms` }}>
              <div><b>{e.t}</b>{e.at && <span className="subtle"> · {fmtDate(e.at)}</span>}</div><div className="muted">{e.d}</div>
            </div>
          ))}
        </div>
      </section>
      <p className="subtle">Removed means the cleanup task is Done. It does not prove the code or access was removed.</p>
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
