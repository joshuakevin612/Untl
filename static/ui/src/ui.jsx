import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { call } from './api';
import { bucketOf, conditionText, fmtDate, progress, relative } from './util';

export const Logo = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="8" cy="8" r="5.5" stroke="#fff" strokeWidth="2" />
    <path d="M8 5v3.2l2 1.3" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const Spinner = () => <span className="spinner" role="status" aria-label="Loading" />;

export function Button({ kind = 'subtle', busy, children, className = '', ...p }) {
  return (
    <button className={`btn ${kind} ${className}`} disabled={busy || p.disabled} {...p}>
      {busy && <Spinner />}<span className="lbl">{children}</span>
    </button>
  );
}

const LABEL = { overdue: 'Overdue', due: 'Due', active: 'Active', removed: 'Removed' };
export const Badge = ({ bucket }) => <span className={`badge ${bucket}`}>{LABEL[bucket]}</span>;

/* Underline tabs with a sliding indicator. */
export function Tabs({ items, value, onChange, label }) {
  const refs = useRef({});
  const [bar, setBar] = useState({ x: 0, w: 0 });
  useLayoutEffect(() => {
    const el = refs.current[value];
    if (el) setBar({ x: el.offsetLeft, w: el.offsetWidth });
  }, [value, items.map((i) => i.count).join()]);
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {items.map((it) => (
        <button key={it.id} ref={(el) => (refs.current[it.id] = el)} role="tab" aria-selected={value === it.id} className={`tab ${it.id}`} onClick={() => onChange(it.id)}>
          {it.label}<span className="tab-n num">{it.count ?? ''}</span>
        </button>
      ))}
      <span className="tab-bar" style={{ width: bar.w, transform: `translateX(${bar.x}px)` }} />
    </div>
  );
}

/* One record as a ruled row. Opens the record; extends in place. */
export function RecordRow({ r, onOpen, onExtended, index = 0 }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const b = r.bucket || bucketOf(r);
  const canExtend = !r.cleanupIssueKey && r.state !== 'Removed';
  const extend = async (reason, newDate) => {
    await call('extend', { id: r.id, reason, newDate });
    toast('Extended to ' + fmtDate(newDate));
    setOpen(false);
    onExtended?.();
  };
  return (
    <article className={`row-item ${b}`} style={{ '--i': Math.min(index, 10) }}>
      <div className="ri-main" role="link" tabIndex={0} onClick={() => onOpen(r)} onKeyDown={(e) => e.key === 'Enter' && onOpen(r)}>
        <div className="ri-title">
          <h3>{r.description}</h3>
          <p className="subtle"><span className="mono">{r.sourceIssueKey}</span><i className="sep" />Until {conditionText(r.condition)}{r.extensions.length > 0 && <><i className="sep" />Extended {r.extensions.length}×</>}</p>
        </div>
        <Badge bucket={b} />
        <div className="ri-when">
          <span className="ri-date">{fmtDate(r.backstopDate)}</span>
          <span className="subtle num">{b === 'removed' ? 'Cleanup done' : relative(r)}</span>
        </div>
        <span className="ri-arrow" aria-hidden="true">→</span>
      </div>
      {b !== 'removed' && <div className={`hair ${b}`} aria-hidden="true"><i style={{ transform: `scaleX(${progress(r)})` }} /></div>}
      {(r.needsReview || r.conditionBroken || r.cleanupIssueKey) && (
        <div className="ri-notes">
          {r.cleanupIssueKey && <span className="subtle">Cleanup task <span className="mono">{r.cleanupIssueKey}</span>{r.state === 'Removed' ? ' is Done' : ' is open'}</span>}
          {r.needsReview && <span className="note warn">The blocker was reopened after it was met. Review this decision.</span>}
          {r.conditionBroken && <span className="note danger">The end condition is broken: the issue or version no longer exists.</span>}
        </div>
      )}
      {canExtend && (
        <div className="ri-actions">
          {!open && <button className="textbtn" onClick={() => setOpen(true)}>Extend <span aria-hidden="true">→</span></button>}
          <div className={`expand ${open ? 'open' : ''}`}><div>{open && <ExtendForm record={r} onSubmit={extend} onCancel={() => setOpen(false)} />}</div></div>
        </div>
      )}
    </article>
  );
}

/* Count-up that respects reduced motion */
export function CountUp({ to }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || to === 0) { setV(to); return; }
    let raf, t0;
    const step = (t) => {
      t0 ??= t;
      const k = Math.min(1, (t - t0) / 700);
      setV(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <>{v}</>;
}

export function Skeleton({ lines = 3, h = 72 }) {
  return (
    <div className="stack-sm" aria-busy="true" aria-label="Loading">
      {Array.from({ length: lines }, (_, i) => <div key={i} className="skel" style={{ height: h, borderRadius: 8 }} />)}
    </div>
  );
}

/* Toasts */
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const id = useRef(0);
  const push = useCallback((text, kind = 'ok') => {
    const k = ++id.current;
    setItems((x) => [...x, { k, text, kind }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.k !== k)), 4000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => <div key={t.k} className={`toast ${t.kind}`}>{t.text}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}

/* Extend form with inline validation */
export function ExtendForm({ record, onSubmit, onCancel }) {
  const [reason, setReason] = useState('');
  const [date, setDate] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverErr, setServerErr] = useState('');
  const min = new Date(Math.max(Date.now(), Date.parse(record.backstopDate)) + 86400000).toISOString().slice(0, 10);
  const reasonErr = reason.trim().length < 5 ? 'Give a reason of at least 5 characters.' : '';
  const dateErr = !date ? 'Pick a new backstop date.' : date < min ? 'Must be later than the current backstop.' : '';
  const submit = async (e) => {
    e.preventDefault(); setTouched(true); setServerErr('');
    if (reasonErr || dateErr) return;
    setBusy(true);
    try { await onSubmit(reason, date); } catch (err) { setServerErr(err.message); setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="stack-sm" noValidate style={{ paddingTop: 12 }}>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="field" style={{ flex: 2, minWidth: 180 }}>
          <label htmlFor={`rs-${record.id}`}>Why does this need to stay?</label>
          <input id={`rs-${record.id}`} className="input" value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={touched && !!reasonErr} placeholder="e.g. Vendor delayed the migration" />
          {touched && reasonErr && <span className="field-err">{reasonErr}</span>}
        </div>
        <div className="field" style={{ flex: 1, minWidth: 140 }}>
          <label htmlFor={`dt-${record.id}`}>New backstop date</label>
          <input id={`dt-${record.id}`} type="date" className="input" min={min} value={date} onChange={(e) => setDate(e.target.value)} aria-invalid={touched && !!dateErr} />
          {touched && dateErr && <span className="field-err">{dateErr}</span>}
        </div>
      </div>
      {serverErr && <div className="notice danger" role="alert">{serverErr}</div>}
      <div className="row"><Button kind="primary" type="submit" busy={busy}>Extend</Button><Button kind="ghost" type="button" onClick={onCancel}>Cancel</Button></div>
    </form>
  );
}

/* One record, used on the board and in the issue panel */
export function RecordCard({ r, onOpen, onExtended, compact }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const b = r.bucket || bucketOf(r);
  const canExtend = !r.cleanupIssueKey && r.state !== 'Removed';
  const extend = async (reason, newDate) => {
    await call('extend', { id: r.id, reason, newDate });
    toast('Extended to ' + fmtDate(newDate));
    setOpen(false);
    onExtended?.();
  };
  return (
    <article className={`card ${onOpen ? 'hover' : ''} ${b === 'overdue' || b === 'due' ? 'flag-' + b : ''}`} onClick={onOpen ? () => onOpen(r) : undefined}>
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <h3>{r.description}</h3>
          <div className="subtle" style={{ marginTop: 2 }}><span className="mono">{r.sourceIssueKey}</span> · until {conditionText(r.condition)}</div>
        </div>
        <Badge bucket={b} />
      </div>
      {b !== 'removed' && (
        <div style={{ marginTop: 12 }}>
          <div className={`meter ${b}`} aria-hidden="true"><i style={{ width: `${progress(r) * 100}%` }} /></div>
          <div className="row between subtle" style={{ marginTop: 4 }}><span>Backstop {fmtDate(r.backstopDate)}</span><span className="num">{relative(r)}</span></div>
        </div>
      )}
      {r.cleanupIssueKey && <div className="subtle" style={{ marginTop: 8 }}>Cleanup task <span className="mono">{r.cleanupIssueKey}</span>{r.state === 'Removed' ? ' is Done' : ' is open'}</div>}
      {r.needsReview && <div className="notice warn" style={{ marginTop: 8 }}>The blocker was reopened after it was met. Review this decision.</div>}
      {r.conditionBroken && <div className="notice danger" style={{ marginTop: 8 }}>The end condition is broken: the issue or version no longer exists.</div>}
      {r.extensions.length > 0 && !compact && <div className="subtle" style={{ marginTop: 8 }}>Extended {r.extensions.length}×</div>}
      {canExtend && (
        <div onClick={(e) => e.stopPropagation()}>
          {!open && <Button kind="ghost" style={{ marginTop: 8, marginLeft: -8 }} onClick={() => setOpen(true)}>Extend…</Button>}
          <div className={`expand ${open ? 'open' : ''}`}><div>{open && <ExtendForm record={r} onSubmit={extend} onCancel={() => setOpen(false)} />}</div></div>
        </div>
      )}
    </article>
  );
}

/* Extend control for the record page */
export function RecordExtend({ r, onExtended }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  if (r.cleanupIssueKey || r.state === 'Removed') return null;
  const extend = async (reason, newDate) => { await call('extend', { id: r.id, reason, newDate }); toast('Extended to ' + fmtDate(newDate)); setOpen(false); onExtended?.(); };
  return (
    <div>
      {!open && <Button kind="subtle" onClick={() => setOpen(true)}>Extend this decision</Button>}
      <div className={`expand ${open ? 'open' : ''}`}><div>{open && <ExtendForm record={r} onSubmit={extend} onCancel={() => setOpen(false)} />}</div></div>
    </div>
  );
}
