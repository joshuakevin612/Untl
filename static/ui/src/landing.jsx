import React, { useEffect, useRef, useState } from 'react';
import { call } from './api';
import { PAGES, createStage } from './stage';

export const Wordmark = ({ className = '' }) => <span className={`wordmark ${className}`}>UNTL</span>;

/** Used when WebGL is unavailable: the same story, without the film. */
function Plain({ nav }) {
  return (
    <div className="plain page">
      <p className="t-label">Temporary decisions · for Jira</p>
      <h1 className="t-display">Nothing temporary should become permanent by accident.</h1>
      <p className="t-lead">Record what is temporary and what ends it. Untl creates the cleanup task when that happens.</p>
      <button className="cta" onClick={() => nav('/board')}>Open the board</button>
    </div>
  );
}

export function Home({ ctx, nav }) {
  const root = useRef(null);
  const [counts, setCounts] = useState(undefined); // undefined: loading, null: unavailable
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    let live = true;
    call('dashboard', { projectKey: ctx.projectKey }).then((d) => live && setCounts(d.counts), () => live && setCounts(null));
    return () => { live = false; };
  }, [ctx.projectKey]);

  useEffect(() => {
    if (counts === undefined || !root.current) return;
    let stage;
    try { stage = createStage({ root: root.current, counts }); if (import.meta.env.MODE === 'mock') window.__stage = stage; } catch (e) { console.error('Stage failed', e); setFallback(true); }
    return () => stage?.dispose();
  }, [counts]);

  if (fallback) return <Plain nav={nav} />;

  return (
    <>
      <div className="spacer" style={{ height: `${PAGES * 100}vh` }} aria-hidden="true" />
      <div className="stage" ref={root}>
        <canvas aria-hidden="true" />
        <div className="labels" data-labels aria-hidden="true" />
        <div className="caps">
          <section data-cap="hero" className="cap hero">
            <p className="t-label lamp">Temporary decisions · for Jira</p>
            <h1 className="hero-mark"><Wordmark /></h1>
            <p className="t-lead">For every &ldquo;just <em className="hl">until</em>&hellip;&rdquo; in your project.</p>
          </section>

          <section data-cap="workaround" className="cap low">
            <div className="copy">
              <p className="t-label lamp">Workarounds</p>
              <h2 className="t-heading">Every team makes temporary decisions.</h2>
              <p className="t-lead">A disabled test. Extra admin access. A hardcoded value. A skipped review.</p>
            </div>
          </section>

          <section data-cap="drift" className="cap low right">
            <div className="copy">
              <p className="t-label lamp">Drift</p>
              <h2 className="t-heading">Then nobody checks.</h2>
              <p className="t-lead">Each was meant to end. The reminder lives in someone's head, and it fades.</p>
            </div>
          </section>

          <section data-cap="end" className="cap low">
            <div className="copy">
              <p className="t-label lamp">The end condition</p>
              <h2 className="t-heading">It ends when something else does.</h2>
              <p className="t-lead">A linked issue is Done, a version ships, or a date passes. Untl creates one cleanup task, linked and assigned.</p>
            </div>
          </section>

          <section data-cap="extend" className="cap low right">
            <div className="copy">
              <p className="t-label lamp">Extensions</p>
              <h2 className="t-heading">Staying takes a reason.</h2>
              <p className="t-lead">Every extension needs a reason and a new date, and it is logged.</p>
            </div>
          </section>

          <section data-cap="board" className="cap low">
            <div className="copy">
              <p className="t-label lamp">The board</p>
              <h2 className="t-heading">Everything temporary, in one place.</h2>
              <p className="t-lead">Active, due and overdue. Shown only to people who can see the issue.</p>
            </div>
          </section>

          <section data-cap="finale" className="cap finale">
            <p className="t-label lamp">Untl</p>
            <h2 className="t-display">Nothing temporary should become permanent by accident.</h2>
            <button className="cta" onClick={() => nav('/board')}>Open the board</button>
          </section>
        </div>

        <div className="rail" aria-hidden="true"><i data-progress /></div>
        <div className="cue t-label" data-cue aria-hidden="true">Scroll<span /></div>
      </div>
    </>
  );
}
