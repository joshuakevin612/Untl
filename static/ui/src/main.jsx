import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { view } from '@forge/bridge';
import './styles.css';
import { Home, Board, RecordPage, IssuePanel } from './pages';
import { ErrorBoundary, ErrorState, NotFound } from './states';
import { Logo, Skeleton, ToastProvider } from './ui';

/* Tiny in-app router: Custom UI runs in an iframe, so we keep the path in state. */
function parse(path) {
  const [p, qs] = path.split('?');
  return { segs: p.split('/').filter(Boolean), query: Object.fromEntries(new URLSearchParams(qs || '')) };
}

function Header({ route, nav, project }) {
  const tabs = [['Home', '/'], ['Board', '/board']];
  const idx = route.segs[0] === 'board' || route.segs[0] === 'record' ? 1 : route.segs.length === 0 ? 0 : -1;
  const refs = useRef([]);
  const [ink, setInk] = useState({ x: 0, w: 0, show: false });
  useLayoutEffect(() => {
    const el = refs.current[idx];
    setInk(el ? { x: el.offsetLeft, w: el.offsetWidth, show: true } : { x: 0, w: 0, show: false });
  }, [idx]);
  return (
    <header className="header">
      <button className="brand" onClick={() => nav('/')} aria-label="Until home"><span className="brand-mark"><Logo /></span>Until</button>
      <nav className="nav" aria-label="Primary">
        {tabs.map(([l, p], i) => <button key={p} ref={(el) => (refs.current[i] = el)} aria-current={idx === i ? 'page' : undefined} onClick={() => nav(p)}>{l}</button>)}
        <span className="nav-ink" style={{ width: ink.w, transform: `translateX(${ink.x}px)`, opacity: ink.show ? 1 : 0 }} />
      </nav>
      <span className="badge neutral project-chip">{project}</span>
    </header>
  );
}

function App() {
  const [ctx, setCtx] = useState(null);
  const [ctxErr, setCtxErr] = useState(null);
  const [path, setPath] = useState(() => (import.meta.env.MODE === 'mock' && new URLSearchParams(location.search).get('path')) || '/');
  const [stack, setStack] = useState([]);
  const nav = useCallback((p) => { setStack((s) => [...s, path]); setPath(p); window.scrollTo?.({ top: 0 }); }, [path]);

  useEffect(() => {
    view.theme?.enable?.().catch?.(() => {});
    view.getContext().then((c) => setCtx({
      accountId: c.accountId, projectKey: c.extension.project.key, issueKey: c.extension.issue?.key,
    }), (e) => setCtxErr(e));
  }, []);

  if (ctxErr) return <div className="app"><ErrorState error={{ kind: 'unknown' }} detail={String(ctxErr)} onRetry={() => location.reload()} /></div>;
  if (!ctx) return <div className="app compact"><Skeleton lines={2} /></div>;
  if (ctx.issueKey) return <div className="app compact"><IssuePanel ctx={ctx} /></div>;

  const route = parse(path);
  const [a, b] = route.segs;
  let page;
  if (route.segs.length === 0) page = <Home ctx={ctx} nav={nav} />;
  else if (a === 'board' && !b) page = <Board ctx={ctx} nav={nav} query={route.query} />;
  else if (a === 'record' && b && route.segs.length === 2) page = <RecordPage id={b} nav={nav} />;
  else page = <NotFound onHome={() => nav('/')} />;

  return (
    <div className="app">
      <Header route={route} nav={nav} project={ctx.projectKey} />
      <main key={path}>{page}</main>
    </div>
  );
}

createRoot(document.getElementById('root')).render(
  <ErrorBoundary><ToastProvider><App /></ToastProvider></ErrorBoundary>,
);
