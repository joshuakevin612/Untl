import React, { useMemo, useState } from 'react';
import { call } from './api';
import { Badge, Button, CountUp, RecordCard, Skeleton, useToast } from './ui';
import { EmptyState, ErrorState, NotFound } from './states';
import { bucketOf, conditionText, fmtDate, relative, todayISO, useAsync } from './util';

const withBucket = (r) => ({ ...r, bucket: r.bucket || bucketOf(r) });

function HeroFlow() {
  return (
    <div className="flow" aria-hidden="true">
      <div className="flow-step flow-a"><span className="flow-icon">✓</span><div><b>PAY-120</b> moves to Done<div className="subtle">End condition met</div></div></div>
      <div className="flow-link" />
      <div className="flow-step flow-b"><span className="flow-icon">+</span><div><b>PAY-131</b> Remove old payment API<div className="subtle">Created, linked and assigned to the owner</div></div></div>
    </div>
  );
}

const STEPS = [
  ['Record it', 'Open any issue, note what is temporary, who owns it and what ends it. Add a backstop date.'],
  ['We watch for the end', 'Done issues and released versions are caught the moment they happen. A daily check covers dates and anything missed.'],
  ['Cleanup appears', 'One cleanup task is created, linked, assigned and commented. Extending needs a reason, and is logged.'],
];

export function Home({ ctx, nav }) {
  const toast = useToast();
  const { data, error, loading, reload } = useAsync(() => call('dashboard', { projectKey: ctx.projectKey }), [ctx.projectKey]);
  const [busy, setBusy] = useState('');
  const run = async (name, label, done) => {
    setBusy(name);
    try { await call(name, { projectKey: ctx.projectKey }); toast(done); reload(); }
    catch (e) { toast(e.message || 'Something went wrong', 'error'); }
    setBusy('');
  };
  const items = useMemo(() => (data?.items || []).map(withBucket), [data]);
  const attention = items.filter((i) => i.bucket === 'overdue' || i.bucket === 'due').slice(0, 3);
  const counts = data?.counts;
  const empty = counts && items.length === 0;

  return (
    <div className="page stack-lg">
      <section className="hero">
        <div className="stack">
          <span className="eyebrow">Until · {ctx.projectKey}</span>
          <h1>Nothing temporary should become permanent by accident.</h1>
          <p className="lead">Until remembers every temporary decision, what would end it, and reopens it the moment that happens.</p>
          <div className="row">
            <Button kind="primary" className="lg" onClick={() => nav('/board')}>Open the board</Button>
            <Button className="lg" busy={busy === 'seedDemo'} onClick={() => run('seedDemo', 'Load demo data', 'Demo data loaded. Close the demo blocker issue to watch it trigger.')}>Load demo data</Button>
          </div>
        </div>
        <HeroFlow />
      </section>

      <section className="stack">
        <div className="row between"><h2>Right now</h2><Button kind="ghost" busy={busy === 'runCheck'} onClick={() => run('runCheck', 'Run check', 'Daily check complete.')}>Run daily check</Button></div>
        {error ? <ErrorState error={error} onRetry={reload} /> : loading && !data ? <Skeleton lines={1} h={96} /> : (
          <div className="grid stats stagger">
            {['overdue', 'due', 'active', 'removed'].map((k, i) => (
              <button key={k} className={`stat ${k}`} style={{ '--i': i }} onClick={() => nav('/board?f=' + k)}>
                <span className="bar" />
                <div className="value"><CountUp to={counts[k]} /></div>
                <div className="label"><Badge bucket={k} /></div>
              </button>
            ))}
          </div>
        )}
      </section>

      {!error && (
        <section className="stack">
          <h2>Needs attention</h2>
          {loading && !data ? <Skeleton lines={2} /> : empty ? (
            <EmptyState title="No temporary decisions yet" body="Record one from any issue's Until panel, or load demo data to see how it behaves." action={<Button kind="primary" busy={busy === 'seedDemo'} onClick={() => run('seedDemo', '', 'Demo data loaded.')}>Load demo data</Button>} />
          ) : attention.length === 0 ? (
            <EmptyState title="All clear" body="Nothing is due or overdue. Everything temporary is still on schedule." />
          ) : (
            <div className="stack-sm stagger">
              {attention.map((r, i) => <div key={r.id} style={{ '--i': i }}><RecordCard r={r} onOpen={() => nav('/record/' + r.id)} onExtended={reload} /></div>)}
            </div>
          )}
        </section>
      )}

      <section className="stack">
        <h2>How it works</h2>
        <div className="grid steps stagger">
          {STEPS.map(([t, b], i) => (
            <div key={t} className="card" style={{ '--i': i }}><div className="step-num">{i + 1}</div><h3>{t}</h3><p className="muted" style={{ marginTop: 4 }}>{b}</p></div>
          ))}
        </div>
      </section>
    </div>
  );
}

const FILTERS = [['all', 'All'], ['overdue', 'Overdue'], ['due', 'Due'], ['active', 'Active'], ['removed', 'Removed']];

export function Board({ ctx, nav, query }) {
  const { data, error, loading, reload } = useAsync(() => call('dashboard', { projectKey: ctx.projectKey }), [ctx.projectKey]);
  const [filter, setFilter] = useState(FILTERS.some(([k]) => k === query.f) ? query.f : 'all');
  const [q, setQ] = useState('');
  const items = useMemo(() => (data?.items || []).map(withBucket), [data]);
  const shown = items.filter((i) => (filter === 'all' || i.bucket === filter) && (i.description + i.sourceIssueKey).toLowerCase().includes(q.toLowerCase()));
  const count = (k) => (k === 'all' ? items.length : items.filter((i) => i.bucket === k).length);
  const extended = (data?.mostExtended || []).map(withBucket);

  if (error) return <ErrorState error={error} onRetry={reload} onHome={() => nav('/')} />;
  return (
    <div className="page stack">
      <div className="row between"><div><span className="eyebrow">Board</span><h2>Temporary decisions</h2></div>
        <input className="input" style={{ width: 220 }} placeholder="Search description or issue" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="seg" role="group" aria-label="Filter">
        {FILTERS.map(([k, l]) => <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l} <span className="subtle num">{loading && !data ? '' : count(k)}</span></button>)}
      </div>
      {loading && !data ? <Skeleton /> : shown.length === 0 ? (
        <EmptyState title={items.length ? 'Nothing matches' : 'No temporary decisions yet'} body={items.length ? 'Try a different filter or search.' : 'Records you add from an issue panel appear here.'} action={items.length ? <Button onClick={() => { setFilter('all'); setQ(''); }}>Clear filters</Button> : <Button kind="primary" onClick={() => nav('/')}>Load demo data</Button>} />
      ) : (
        <div className="stack-sm stagger" key={filter + q}>
          {shown.map((r, i) => <div key={r.id} style={{ '--i': Math.min(i, 8) }}><RecordCard r={r} onOpen={() => nav('/record/' + r.id)} onExtended={reload} /></div>)}
        </div>
      )}
      {extended.length > 0 && filter === 'all' && !q && (
        <section className="stack-sm" style={{ paddingTop: 16 }}>
          <h3>Most extended</h3>
          <div className="card" style={{ padding: 0 }}>
            {extended.map((r, i) => (
              <button key={r.id} className="row between" onClick={() => nav('/record/' + r.id)} style={{ width: '100%', padding: '12px 16px', background: 'none', border: 0, borderTop: i ? '1px solid var(--border)' : 0, cursor: 'pointer', font: 'inherit', color: 'inherit', textAlign: 'left' }}>
                <span><span className="mono">{r.sourceIssueKey}</span> {r.description}</span><span className="badge neutral num">{r.extensions.length}× extended</span>
              </button>
            ))}
          </div>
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
      <button className="link" onClick={() => nav('/board')}>← Back to board</button>
      <RecordCard r={r} onExtended={reload} />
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
