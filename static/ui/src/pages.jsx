import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { call } from './api';
import { Badge, Button, ExtendForm, RecordCard, RecordExtend, Skeleton, useToast } from './ui';
import { EmptyState, ErrorState, NotFound } from './states';
import { bucketOf, conditionText, fmtDate, relative, todayISO, useAsync } from './util';

const withBucket = (r) => ({ ...r, bucket: r.bucket || bucketOf(r) });

const ZOOMS = [['30', '30 days', -10, 30], ['90', '90 days', -20, 90], ['all', 'All', null, null]];
const DAY = 86400000;
const dayOf = (iso) => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.parse(todayISO() + 'T00:00:00Z')) / DAY);
const order = { overdue: 0, due: 1, active: 2, removed: 3 };
const short = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/* The timeline: every decision is a stem standing on the date line, at its backstop date. */
function Timeline({ items, sel, onSelect, zoom, width }) {
  const dated = items.map((r) => ({ r, d: dayOf(r.backstopDate) }));
  const z = ZOOMS.find(([k]) => k === zoom);
  const ds = dated.map((x) => x.d);
  let lo = z[2] ?? Math.min(-14, ...ds) - 6, hi = z[3] ?? Math.max(45, ...ds) + 10;
  if (hi - lo < 20) hi = lo + 20;
  const pct = (d) => ((d - lo) / (hi - lo)) * 100;
  const px = (d) => (pct(d) / 100) * width;
  // Greedy lanes so labels never collide.
  const placed = [];
  const lanes = [];
  [...dated].sort((x, y) => x.d - y.d).forEach((x) => {
    const w = Math.min(230, 8 + Math.min(30, x.r.description.length) * 7.2);
    const x0 = px(x.d);
    const flip = x0 + w + 14 > width;
    const span = flip ? [x0 - w - 14, x0 + 6] : [x0 - 6, x0 + w + 14];
    let lane = lanes.findIndex((spans) => spans.every(([s, e]) => e + 10 < span[0] || span[1] + 10 < s));
    if (lane === -1) { lane = lanes.length; lanes.push([]); }
    lanes[lane].push(span);
    placed.push({ ...x, lane, w });
  });
  const maxLane = Math.max(0, ...placed.map((x) => x.lane));
  const H = 150 + Math.min(maxLane, 5) * 46;
  // Month ticks.
  const ticks = [];
  const base = new Date(todayISO() + 'T00:00:00Z');
  for (let k = -3; k < 40; k++) {
    const m = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + k, 1));
    const d = Math.round((m - base) / DAY);
    if (d >= lo && d <= hi) ticks.push({ d, label: m.toLocaleDateString(undefined, { month: 'short', year: m.getUTCMonth() === 0 ? 'numeric' : undefined, timeZone: 'UTC' }) });
  }
  const toDay = pct(0);
  return (
    <div className="tl" style={{ height: H }}>
      <div className="tl-past" style={{ width: `${Math.max(0, Math.min(100, toDay))}%` }} />
      <div className="tl-axis" />
      {ticks.map((t) => <span key={t.d} className="tl-tick" style={{ left: `${pct(t.d)}%` }}><i />{t.label}</span>)}
      {toDay >= 0 && toDay <= 100 && <div className="tl-today" style={{ left: `${toDay}%` }}><span>Today</span></div>}
      {placed.map(({ r, d, lane, w }, i) => {
        const on = sel === r.id;
        const left = pct(d);
        const flip = px(d) + w + 14 > width;
        return (
          <button key={r.id} className={`stem ${r.bucket} ${on ? 'on' : ''} ${flip ? 'flip' : ''}`} style={{ left: `${left}%`, '--h': `${64 + lane * 46}px`, '--i': i }} onClick={() => onSelect(r.id)} aria-pressed={on} aria-label={`${r.description}, ${fmtDate(r.backstopDate)}`}>
            <i className="stem-line" /><i className="stem-dot" /><span className="stem-label">{short(r.description, 30)}</span>
          </button>
        );
      })}
    </div>
  );
}

function Detail({ r, nav, onExtended }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [r.id]);
  const canExtend = !r.cleanupIssueKey && r.state !== 'Removed';
  const extend = async (reason, newDate) => {
    await call('extend', { id: r.id, reason, newDate });
    toast('Extended to ' + fmtDate(newDate));
    setOpen(false);
    onExtended?.(r.id);
  };
  return (
    <section className="detail" key={r.id}>
      <div className="detail-main">
        <h2 className="detail-title">{r.description}</h2>
        <p className="detail-meta"><span className="mono">{r.sourceIssueKey}</span><i className="sep" />{r.cleanupIssueKey ? <>Cleanup task <span className="mono">{r.cleanupIssueKey}</span></> : <>Ends when {conditionText(r.condition)}</>}</p>
        {(r.needsReview || r.conditionBroken) && <p className="detail-flag">{r.needsReview ? 'Blocker reopened after it was met.' : 'End condition no longer exists.'}</p>}
      </div>
      <div className="detail-side">
        <div className="detail-date"><b>{fmtDate(r.backstopDate)}</b><span>{r.bucket === 'removed' ? 'Cleanup done' : relative(r)}</span></div>
        <div className="detail-acts">
          <button className="textbtn" onClick={() => nav('/record/' + r.id)}>Open</button>
          {canExtend && <button className="textbtn" onClick={() => setOpen(!open)}>{open ? 'Close' : 'Extend'}</button>}
        </div>
      </div>
      <div className={`expand detail-form ${open ? 'open' : ''}`}><div>{open && <ExtendForm record={r} onSubmit={extend} onCancel={() => setOpen(false)} />}</div></div>
    </section>
  );
}

export function Board({ ctx, nav }) {
  const toast = useToast();
  const { data, error, reload } = useAsync(() => call('dashboard', { projectKey: ctx.projectKey }), [ctx.projectKey]);
  const [zoom, setZoom] = useState('all');
  const [sel, setSel] = useState(null);
  const [busy, setBusy] = useState('');
  const [checked, setChecked] = useState(null); // { at: Date, flash: bool }
  const box = useRef(null);
  const [width, setWidth] = useState(900);
  useLayoutEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(box.current);
    return () => ro.disconnect();
  });
  const items = useMemo(() => (data?.items || []).map(withBucket).sort((a, b) => order[a.bucket] - order[b.bucket] || a.backstopDate.localeCompare(b.backstopDate)), [data]);
  const byDate = useMemo(() => [...items].sort((a, b) => a.backstopDate.localeCompare(b.backstopDate)), [items]);
  const current = items.find((i) => i.id === sel) || items[0];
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
  const onKey = (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const i = byDate.findIndex((x) => x.id === current?.id);
    const n = byDate[Math.min(byDate.length - 1, Math.max(0, i + (e.key === 'ArrowRight' ? 1 : -1)))];
    if (n) setSel(n.id);
  };

  if (error) return <ErrorState error={error} onRetry={reload} onHome={() => nav('/')} />;
  return (
    <div className="board page" onKeyDown={onKey}>
      <header className="ix-head">
        <h1 className="board-title">Temporary decisions</h1>
        <div className="tools">
          <div className="zoom" role="group" aria-label="Range">{ZOOMS.map(([k, l]) => <button key={k} aria-pressed={zoom === k} onClick={() => setZoom(k)}>{l}</button>)}</div>
          <button className={`check ${busy === 'check' ? 'busy' : ''} ${checked?.flash ? 'done' : ''}`} onClick={check} aria-live="polite">
            <span className="check-ic" aria-hidden="true">{busy === 'check' ? <i className="spinner" /> : checked?.flash ? '✓' : ''}</span>
            <span>{busy === 'check' ? 'Checking…' : checked?.flash ? 'Checked' : 'Run check'}</span>
          </button>
        </div>
      </header>
      {checked && <p className="last-checked subtle">Last checked {checked.at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p>}

      {!ready ? <div className="skel" style={{ height: 220 }} aria-busy="true" /> : items.length === 0 ? (
        <EmptyState title="Nothing yet" body="Add one from any issue." action={<Button kind="primary" busy={busy === 'seed'} onClick={seed}>Load demo data</Button>} />
      ) : (
        <>
          <div ref={box} className="tl-wrap" tabIndex={0} aria-label="Timeline. Use left and right arrow keys to move between decisions.">
            <Timeline items={items} sel={current.id} onSelect={setSel} zoom={zoom} width={width} />
          </div>
          <p className="tl-hint subtle">← → to move</p>
          <Detail r={current} nav={nav} onExtended={(id) => { setSel(id); reload(); }} />
        </>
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
