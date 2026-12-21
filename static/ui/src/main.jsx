import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { view } from '@forge/bridge';
import '@fontsource-variable/archivo/wdth.css';
import '@fontsource-variable/geist';
import './styles.css';
import { Board, RecordPage, IssuePanel } from './pages';
import { Home, Wordmark } from './landing';
import { ErrorBoundary, ErrorState, NotFound } from './states';
import { Skeleton, ToastProvider } from './ui';

/* Tiny in-app router: Custom UI runs in an iframe, so the path lives in state. */
function parse(path) {
  const [p, qs] = path.split('?');
  return { segs: p.split('/').filter(Boolean), query: Object.fromEntries(new URLSearchParams(qs || '')) };
}

const ITEMS = [{ id: 'home', label: 'Home', path: '/' }, { id: 'board', label: 'Board', path: '/board' }];

function Header({ route, go, project }) {
  const refs = useRef({});
  const [line, setLine] = useState({ x: 0, w: 0, on: false });
  const active = route.segs.length === 0 ? 'home' : ['board', 'record'].includes(route.segs[0]) ? 'board' : null;
  useLayoutEffect(() => {
    const el = refs.current[active];
    setLine(el ? { x: el.offsetLeft, w: el.offsetWidth, on: true } : { x: 0, w: 0, on: false });
  }, [active]);
  return (
    <header className={`header ${route.segs.length ? 'solid' : ''}`}>
      <div className="head-l">
        <button className="brand" onClick={() => go('/')} aria-label="Untl home"><Wordmark /></button>
        <nav className="nav" aria-label="Primary">
          {ITEMS.map((it) => <button key={it.id} ref={(el) => (refs.current[it.id] = el)} aria-current={active === it.id ? 'true' : undefined} onClick={() => go(it.path)}>{it.label}</button>)}
          <span className="nav-line" style={{ width: line.w, transform: `translateX(${line.x}px)`, opacity: line.on ? 1 : 0 }} />
        </nav>
      </div>
      <span className="proj">{project}</span>
    </header>
  );
}

function App() {
  const [ctx, setCtx] = useState(null);
  const [ctxErr, setCtxErr] = useState(null);
  const [path, setPath] = useState(() => (import.meta.env.MODE === 'mock' && new URLSearchParams(location.search).get('path')) || '/');
  const [veil, setVeil] = useState(null);
  const busy = useRef(false);

  useEffect(() => {
    view.getContext().then((c) => setCtx({ accountId: c.accountId, projectKey: c.extension.project.key, issueKey: c.extension.issue?.key }), (e) => setCtxErr(e));
  }, []);

  /* A short fade to ink between pages. */
  const go = useCallback((p) => {
    if (busy.current) return;
    busy.current = true; setVeil('cover');
    setTimeout(() => { setPath(p); window.scrollTo({ top: 0 }); setVeil('reveal'); }, 300);
    setTimeout(() => { setVeil(null); busy.current = false; }, 850);
  }, []);

  if (ctxErr) return <div className="app"><ErrorState error={{ kind: 'unknown' }} detail={String(ctxErr)} onRetry={() => location.reload()} /></div>;
  if (!ctx) return <div className="app compact"><Skeleton lines={2} /></div>;
  if (ctx.issueKey) return <div className="app compact"><IssuePanel ctx={ctx} /></div>;

  const route = parse(path);
  const [a, b] = route.segs;
  const home = route.segs.length === 0;
  let page;
  if (home) page = <Home ctx={ctx} nav={go} />;
  else if (a === 'board' && !b) page = <Board ctx={ctx} nav={go} query={route.query} />;
  else if (a === 'record' && b && route.segs.length === 2) page = <RecordPage id={b} nav={go} />;
  else page = <NotFound onHome={() => go('/')} />;

  return (
    <>
      {!home && <div className="ambient" aria-hidden="true"><i className="amb-cone" /><i className="amb-floor" /><i className="amb-run" /></div>}
      <Header route={route} go={go} project={ctx.projectKey} />
      <div className={`app ${home ? 'wide' : ''}`}><main key={path}>{page}</main></div>
      {veil && <div className={`veil ${veil}`} aria-hidden="true" />}
    </>
  );
}

createRoot(document.getElementById('root')).render(<ErrorBoundary><ToastProvider><App /></ToastProvider></ErrorBoundary>);
