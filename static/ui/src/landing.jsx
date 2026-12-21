import React, { useEffect, useMemo, useRef, useState } from 'react';
import { call } from './api';
import { Button, RecordCard, Skeleton, useToast } from './ui';
import { EmptyState, ErrorState } from './states';
import { CountUp, Dust, Magnetic, Pointer, Reveal, SplitWords, useScrollEngine } from './fx';
import { bucketOf, useAsync } from './util';

const withBucket = (r) => ({ ...r, bucket: r.bucket || bucketOf(r) });

const MANIFESTO = 'A disabled test. Extra admin access. A hardcoded value. A skipped review. Each one was meant to end. Nobody remembers to check.';
const MARQUEE_A = ['Temporary', 'Until PAY-120 is done', 'Until v2.0 ships', 'Until Friday', 'Reopened', 'Extended', 'Removed'];
const MARQUEE_B = ['Nothing temporary should become permanent', 'by accident', 'Record it', 'Watch for the end', 'Cleanup appears'];
const FEATURES = [
  ['01', 'Record', 'A panel on every issue. What is temporary, who owns it, what ends it, and a backstop date.'],
  ['02', 'Conditions', 'A linked issue is Done. A fix version is released. Or a date passes. Whichever comes first.'],
  ['03', 'Trigger', 'Jira events the moment they happen, and a daily sweep for anything missed.'],
  ['04', 'Cleanup', 'One task, linked, assigned to the owner or the project lead, with a comment on the source.'],
  ['05', 'Extend', 'Staying costs a reason and a new date. Every extension is logged, forever.'],
  ['06', 'Ask', 'A Rovo agent that answers what is due in your project, only for issues you can see.'],
];

function Orbit() {
  return (
    <svg className="orbit" viewBox="0 0 400 400" aria-hidden="true">
      <defs>
        <linearGradient id="gg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f6e08a" /><stop offset="1" stopColor="#a67c1a" /></linearGradient>
      </defs>
      <g className="ring r1"><circle cx="200" cy="200" r="190" fill="none" stroke="url(#gg)" strokeWidth="1" strokeDasharray="2 10" /><circle cx="200" cy="10" r="5" fill="#f6e08a" /></g>
      <g className="ring r2"><circle cx="200" cy="200" r="145" fill="none" stroke="url(#gg)" strokeWidth="1.5" strokeDasharray="60 14 6 14" /><circle cx="345" cy="200" r="4" fill="#d4af37" /></g>
      <g className="ring r3"><circle cx="200" cy="200" r="100" fill="none" stroke="url(#gg)" strokeWidth="1" opacity=".7" /><circle cx="200" cy="100" r="3.5" fill="#f6e08a" /></g>
      <circle className="core" cx="200" cy="200" r="46" fill="none" stroke="url(#gg)" strokeWidth="2" />
      <line className="hand h1" x1="200" y1="200" x2="200" y2="168" stroke="#f6e08a" strokeWidth="3" strokeLinecap="round" />
      <line className="hand h2" x1="200" y1="200" x2="200" y2="150" stroke="#d4af37" strokeWidth="2" strokeLinecap="round" />
      <circle cx="200" cy="200" r="4" fill="#f6e08a" />
    </svg>
  );
}

function Intro({ onDone }) {
  const [gone, setGone] = useState(false);
  useEffect(() => { const t = setTimeout(() => { setGone(true); onDone?.(); }, 2100); return () => clearTimeout(t); }, []);
  if (gone) return null;
  return (
    <div className="intro" aria-hidden="true">
      <div className="intro-panel top" /><div className="intro-panel bottom" />
      <div className="intro-mark"><span>U</span><span>N</span><span>T</span><span>L</span></div>
      <div className="intro-line" />
    </div>
  );
}

export function Home({ ctx, nav }) {
  const root = useRef(null);
  const toast = useToast();
  const [ready, setReady] = useState(false);
  useScrollEngine(root);
  const { data, error, loading, reload } = useAsync(() => call('dashboard', { projectKey: ctx.projectKey }), [ctx.projectKey]);
  const [busy, setBusy] = useState('');
  const run = async (name, done) => {
    setBusy(name);
    try { await call(name, { projectKey: ctx.projectKey }); toast(done); reload(); } catch (e) { toast(e.message || 'Something went wrong', 'error'); }
    setBusy('');
  };
  const items = useMemo(() => (data?.items || []).map(withBucket), [data]);
  const attention = items.filter((i) => i.bucket === 'overdue' || i.bucket === 'due').slice(0, 3);
  const counts = data?.counts;
  const empty = counts && items.length === 0;
  const words = MANIFESTO.split(' ');
  const goto = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  useEffect(() => { window.__untlGoto = goto; return () => { delete window.__untlGoto; }; });

  return (
    <div className="landing" ref={root}>
      <Intro onDone={() => setReady(true)} />
      <div className="bg" aria-hidden="true"><i className="blob b1" /><i className="blob b2" /><i className="blob b3" /><i className="grain" /></div>
      <Dust />
      <Pointer />

      {/* HERO */}
      <section id="top" className="hero" data-scrub="exit">
        <div className="hero-orbit"><Orbit /></div>
        <div className="hero-inner">
          <div className={`eyebrow-gold rv rv-up ${ready ? 'in' : ''}`} style={{ '--d': '0ms' }}><i className="live-dot" />Untl · {ctx.projectKey}</div>
          <h1 className="display"><SplitWords now={ready} text="Nothing temporary should become permanent by accident." base={150} step={80} /></h1>
          <p className={`lead rv rv-up ${ready ? 'in' : ''}`} style={{ '--d': '1100ms' }}>Untl remembers every temporary decision, what would end it, and reopens it the moment that happens.</p>
          <div className={`cta-row rv rv-up ${ready ? 'in' : ''}`} style={{ '--d': '1300ms' }}>
            <Magnetic><button className="gbtn primary" onClick={() => nav('/board')}><span>Open the board</span><i /></button></Magnetic>
            <Magnetic><button className="gbtn ghost" disabled={busy === 'seedDemo'} onClick={() => run('seedDemo', 'Demo data loaded. Close the demo blocker to watch it trigger.')}><span>{busy === 'seedDemo' ? 'Loading…' : 'Load demo data'}</span><i /></button></Magnetic>
          </div>
          {counts && (
            <div className={`hero-chips rv rv-up ${ready ? 'in' : ''}`} style={{ '--d': '1500ms' }}>
              <span className="chip"><i className="d overdue" />{counts.overdue} overdue</span>
              <span className="chip"><i className="d due" />{counts.due} due</span>
              <span className="chip"><i className="d active" />{counts.active} active</span>
            </div>
          )}
        </div>
        <button className="scroll-cue" onClick={() => goto('manifesto')} aria-label="Scroll to the story"><span>Scroll</span><i /></button>
      </section>

      {/* MARQUEE */}
      <section className="marquee" aria-hidden="true">
        {[MARQUEE_A, MARQUEE_B].map((row, k) => (
          <div className={`mq-row ${k ? 'rev' : ''}`} key={k}>
            <div className="mq-track">{[0, 1].map((n) => <div className="mq-set" key={n}>{row.map((t, i) => <span key={i} className={i % 2 ? 'o' : ''}>{t}<b>✦</b></span>)}</div>)}</div>
          </div>
        ))}
      </section>

      {/* MANIFESTO: words ignite as you scroll */}
      <section id="manifesto" className="manifesto" data-scrub="pin" style={{ '--n': words.length }}>
        <div className="sticky">
          <div className="eyebrow-gold"><i className="live-dot" />The problem</div>
          <p className="mtext">{words.map((w, i) => <span key={i} className="mw" style={{ '--i': i }}>{w} </span>)}</p>
          <div className="mbar"><i /></div>
        </div>
      </section>

      {/* STORY: pinned, scrubbed */}
      <section id="story" className="story" data-scrub="pin">
        <div className="sticky">
          <div className="story-left">
            <div className="eyebrow-gold"><i className="live-dot" />How it works</div>
            <h2 className="h2">Three moves. <em>No one has to remember.</em></h2>
            {['Record it', 'We watch for the end', 'The cleanup appears'].map((t, i) => (
              <div key={t} className={`step s${i}`}><span className="num">0{i + 1}</span><div><h3>{t}</h3><p>{['Note what is temporary, who owns it, and what ends it.', 'Issue and version events, plus a daily sweep for dates.', 'One task, linked and assigned. Extending needs a reason.'][i]}</p></div></div>
            ))}
          </div>
          <div className="story-stage tilt">
            <div className="stage-glow" />
            <div className="node n1"><span className="tick">✓</span><div><b>PAY-120</b> moves to Done<small>End condition met</small></div></div>
            <div className="wire"><i /></div>
            <div className="node n2"><span className="tick plus">+</span><div><b>PAY-131</b> Remove old payment API<small>Created, linked, assigned to the owner</small></div></div>
            <div className="bubble"><b>Untl</b> Its end condition was met. Created PAY-131 and assigned it to the owner.</div>
          </div>
        </div>
      </section>

      {/* HORIZONTAL FEATURES */}
      <section id="features" className="hscroll" data-scrub="pin" style={{ '--n': FEATURES.length }}>
        <div className="sticky">
          <div className="h-head"><div className="eyebrow-gold"><i className="live-dot" />What is inside</div><div className="hprog"><i /></div></div>
          <div className="htrack">
            {FEATURES.map(([n, t, b], i) => (
              <article className="fcard tilt" key={n} style={{ '--i': i }}>
                <span className="fnum">{n}</span><h3>{t}</h3><p>{b}</p><div className="fshine" />
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* LIVE */}
      <section id="live" className="live">
        <Reveal><div className="eyebrow-gold"><i className="live-dot" />Live in {ctx.projectKey}</div></Reveal>
        <Reveal delay={80}><h2 className="h2">Right now, <em>in your project.</em></h2></Reveal>
        {error ? <ErrorState error={error} onRetry={reload} /> : loading && !data ? <Skeleton lines={1} h={140} /> : (
          <div className="meters">
            {['overdue', 'due', 'active', 'removed'].map((k, i) => {
              const total = Math.max(1, items.length);
              return (
                <Reveal key={k} delay={i * 90}>
                  <button className={`meter-tile tilt ${k}`} onClick={() => nav('/board?f=' + k)}>
                    <svg viewBox="0 0 120 120" className="mring"><circle cx="60" cy="60" r="52" className="mtrack" /><circle cx="60" cy="60" r="52" className="mfill" style={{ '--v': counts[k] / total }} /></svg>
                    <span className="mval"><CountUp to={counts[k]} /></span>
                    <span className="mlab">{k}</span>
                    <div className="fshine" />
                  </button>
                </Reveal>
              );
            })}
          </div>
        )}
        {!error && (loading && !data ? null : empty ? (
          <Reveal><EmptyState title="No temporary decisions yet" body="Record one from any issue's panel, or load demo data to see it work." action={<Button kind="primary" busy={busy === 'seedDemo'} onClick={() => run('seedDemo', 'Demo data loaded.')}>Load demo data</Button>} /></Reveal>
        ) : attention.length > 0 && (
          <div className="attn">
            <Reveal><h3 className="attn-h">Needs attention</h3></Reveal>
            {attention.map((r, i) => <Reveal key={r.id} delay={i * 110}><RecordCard r={r} onOpen={() => nav('/record/' + r.id)} onExtended={reload} /></Reveal>)}
          </div>
        ))}
        <Reveal><div className="row" style={{ justifyContent: 'center', marginTop: 24 }}><Button kind="ghost" busy={busy === 'runCheck'} onClick={() => run('runCheck', 'Daily check complete.')}>Run daily check</Button></div></Reveal>
      </section>

      {/* CLOSER */}
      <section className="closer" data-scrub="view">
        <div className="closer-glow" />
        <Reveal><h2 className="display big">Make it temporary. <em>Truly.</em></h2></Reveal>
        <Reveal delay={150}><p className="lead">Every workaround gets an end. Untl makes sure it arrives.</p></Reveal>
        <Reveal delay={300}><Magnetic strength={0.35}><button className="gbtn primary lg" onClick={() => nav('/board')}><span>Open the board</span><i /></button></Magnetic></Reveal>
        <div className="foot">Untl · Codegeist 2026</div>
      </section>
    </div>
  );
}
