import { useCallback, useEffect, useRef, useState } from 'react';

export const todayISO = () => new Date().toISOString().slice(0, 10);

export function bucketOf(r) {
  if (r.state === 'Removed') return 'removed';
  if (todayISO() > r.backstopDate) return 'overdue';
  return r.state === 'Due' ? 'due' : 'active';
}

export function daysBetween(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

export function relative(r) {
  const d = daysBetween(todayISO(), r.backstopDate);
  if (d === 0) return 'today';
  const n = Math.abs(d);
  const t = n === 1 ? '1 day' : `${n} days`;
  return d > 0 ? `in ${t}` : `${t} overdue`;
}

/** 0..1 of the way from creation to the backstop date. */
export function progress(r) {
  const start = Date.parse(r.createdAt), end = Date.parse(r.backstopDate + 'T00:00:00Z');
  if (!(end > start)) return 1;
  return Math.min(1, Math.max(0.03, (Date.now() - start) / (end - start)));
}

export function conditionText(c) {
  if (c.type === 'issue') return `${c.issueKey} is Done`;
  if (c.type === 'version') return `version ${c.versionId} is released`;
  return 'backstop date only';
}

export const fmtDate = (s) => new Date(s.length === 10 ? s + 'T00:00:00Z' : s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function useAsync(fn, deps) {
  const [s, setS] = useState({ data: undefined, error: undefined, loading: true });
  const seq = useRef(0);
  const run = useCallback(() => {
    const id = ++seq.current;
    setS((p) => ({ ...p, loading: true, error: undefined }));
    fn().then(
      (data) => id === seq.current && setS({ data, error: undefined, loading: false }),
      (error) => id === seq.current && setS({ data: undefined, error, loading: false }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { run(); return () => { seq.current++; }; }, [run]);
  return { ...s, reload: run };
}
