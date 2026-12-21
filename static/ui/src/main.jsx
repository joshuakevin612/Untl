import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { view } from '@forge/bridge';
import './styles.css';
import { Board, RecordPage, IssuePanel } from './pages';
import { Home } from './landing';
import { Dust, Pointer } from './fx';
import { ErrorBoundary, ErrorState, NotFound } from './states';
import { Logo, Skeleton, ToastProvider } from './ui';

/* Tiny in-app router: Custom UI runs in an iframe, so the path lives in state. */
function parse(path) {
  const [p, qs] = path.split('?');
  return { segs: p.split('/').filter(Boolean), query: Object.fromEntries(new URLSearchParams(qs || '')) };
}

const ITEMS = [
  { id: 'home', label: 'Home', path: '/' },
  { id: 'story', label: 'Story', anchor: 'story' },
  { id: 'live', label: 'Live', anchor: 'live' },
  { id: 'board', label: 'Board', path: '/board' },
];

function Nav({ route, go, goSection, project }) {
  const [hidden, setHidden] = useState(false);
  const [spy, setSpy] = useState('top');
  const [hover, setHover] = useState(null);
  const wrap = useRef(null);
  const refs = useRef({});
  const onHome = route.segs.length === 0;

  useEffect(() => {
    let last = window.scrollY;
    const on = () => {
      const y = window.scrollY, max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      document.documentElement.style.setProperty('--sp', (y / max).toFixed(4));
      setHidden(y > 140 && y > last + 2 ? true : y < last - 2 || y < 140 ? false : hidden);
      last = y;
      if (onHome) {
        let cur = 'top';
        for (const id of ['story', 'live']) { const el = document.getElementById(id); if (el && el.getBoundingClientRect().top < window.innerHeight * 0.5) cur = id; }
        setSpy(cur);
      }
    };
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [onHome]);

  const active = (it) => (it.path === '/' ? onHome && (spy === 'top') : it.path === '/board' ? ['board', 'record'].includes(route.segs[0]) : onHome && spy === it.anchor);
  const target = hover || ITEMS.find(active)?.id;
  const rect = target && refs.current[target];
  const click = (it) => (it.path ? (it.path === '/' && onHome ? window.scrollTo({ top: 0, behavior: 'smooth' }) : go(it.path)) : goSection(it.anchor));

  return (
    <div className={`nav-wrap ${hidden ? 'hide' : ''}`} ref={wrap}>
      <div className="pill">
        <button className="brand" onClick={() => click(ITEMS[0])} aria-label="Untl home"><span className="brand-mark"><Logo size={13} /></span>UNTL</button>
        <nav className="nav" aria-label="Primary" onMouseLeave={() => setHover(null)}>
          <span className="nav-hover" style={rect ? { width: rect.offsetWidth, transform: `translateX(${rect.offsetLeft}px)`, opacity: hover ? 1 : 0.55 } : undefined} />
          {ITEMS.map((it) => (
            <button key={it.id} ref={(el) => (refs.current[it.id] = el)} aria-current={active(it) ? 'true' : undefined} onMouseEnter={() => setHover(it.id)} onClick={() => click(it)}>{it.label}</button>
          ))}
        </nav>
        <span className="nav-chip">{project}</span>
      </div>
    </div>
  );
}

function App() {
  const [ctx, setCtx] = useState(null);
  const [ctxErr, setCtxErr] = useState(null);
  const [path, setPath] = useState(() => (import.meta.env.MODE === 'mock' && new URLSearchParams(location.search).get('path')) || '/');
  const [curtain, setCurtain] = useState(null);
  const busy = useRef(false);

  useEffect(() => {
    view.getContext().then((c) => setCtx({ accountId: c.accountId, projectKey: c.extension.project.key, issueKey: c.extension.issue?.key }), (e) => setCtxErr(e));
  }, []);

  /* Gold curtain wipes between pages. */
  const go = useCallback((p, then) => {
    if (busy.current) return;
    busy.current = true; setCurtain('cover');
    setTimeout(() => { setPath(p); window.scrollTo({ top: 0 }); setCurtain('reveal'); then?.(); }, 430);
    setTimeout(() => { setCurtain(null); busy.current = false; }, 1000);
  }, []);
  const goSection = useCallback((id) => {
    const scroll = () => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (parse(path).segs.length === 0) scroll(); else go('/', () => setTimeout(scroll, 650));
  }, [path, go]);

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
      <div className="progress" aria-hidden="true" />
      <Nav route={route} go={go} goSection={goSection} project={ctx.projectKey} />
      {!home && <div className="bg" aria-hidden="true" style={{ position: 'fixed' }}><i className="blob b1" /><i className="blob b2" /><i className="grain" /></div>}
      {!home && <><Dust count={40} /><Pointer /></>}
      <div className={`app ${home ? 'wide' : ''}`}><main key={path}>{page}</main></div>
      {curtain && <div className={`curtain ${curtain}`} aria-hidden="true" />}
    </>
  );
}

createRoot(document.getElementById('root')).render(<ErrorBoundary><ToastProvider><App /></ToastProvider></ErrorBoundary>);
