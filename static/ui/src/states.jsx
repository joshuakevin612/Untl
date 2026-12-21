import React from 'react';
import { Button } from './ui';

const Art = ({ children }) => (
  <svg className="art" viewBox="0 0 120 120" fill="none" aria-hidden="true">
    <circle cx="60" cy="60" r="54" fill="var(--brand-soft)" />
    {children}
  </svg>
);

export function NotFound({ what = 'page', onHome }) {
  return (
    <div className="state page" role="alert">
      <div className="code404" aria-label="404"><span>4</span><span>0</span><span>4</span></div>
      <h2>We can't find that {what}</h2>
      <p>It may have been removed, or you may not have access to its source issue. Until never shows records you can't view.</p>
      <Button kind="primary" onClick={onHome}>Back to home</Button>
    </div>
  );
}

const COPY = {
  network: { title: "Can't reach Jira right now", body: 'Check your connection and try again. Your records are safe.', art: 'wifi' },
  forbidden: { title: "You don't have access", body: "You need permission to view the source issue to see this. Ask a project admin if you think this is a mistake.", art: 'lock' },
  unknown: { title: 'Something went wrong', body: 'An unexpected error stopped this from loading. Try again, and if it keeps happening, tell the app owner.', art: 'warn' },
};

export function ErrorState({ error, onRetry, onHome, detail }) {
  const c = COPY[error?.kind] || COPY.unknown;
  return (
    <div className="state page" role="alert">
      <Art>
        {c.art === 'lock' && <><rect x="38" y="54" width="44" height="34" rx="6" fill="var(--brand)" /><path d="M46 54v-8a14 14 0 0 1 28 0v8" stroke="var(--brand)" strokeWidth="6" strokeLinecap="round" /></>}
        {c.art === 'wifi' && <><path d="M30 52a42 42 0 0 1 60 0M42 64a26 26 0 0 1 36 0M54 76a10 10 0 0 1 12 0" stroke="var(--brand)" strokeWidth="6" strokeLinecap="round" /><circle cx="60" cy="88" r="4" fill="var(--brand)" /></>}
        {c.art === 'warn' && <><path d="M60 30 92 88H28L60 30Z" fill="var(--brand)" stroke="var(--brand)" strokeWidth="6" strokeLinejoin="round" /><path d="M60 50v18" stroke="#fff" strokeWidth="6" strokeLinecap="round" /><circle cx="60" cy="78" r="3.5" fill="#fff" /></>}
      </Art>
      <h2>{c.title}</h2>
      <p>{c.body}</p>
      <div className="row" style={{ justifyContent: 'center' }}>
        {onRetry && <Button kind="primary" onClick={onRetry}>Try again</Button>}
        {onHome && <Button onClick={onHome}>Back to home</Button>}
      </div>
      {detail && <details className="subtle" style={{ marginTop: 16, maxWidth: 480 }}><summary style={{ cursor: 'pointer' }}>Technical details</summary><pre style={{ whiteSpace: 'pre-wrap', textAlign: 'left' }}>{detail}</pre></details>}
    </div>
  );
}

export class ErrorBoundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return <ErrorState error={{ kind: 'unknown' }} detail={String(this.state.error?.stack || this.state.error)} onRetry={() => this.setState({ error: null })} />;
  }
}

export function EmptyState({ title, body, action }) {
  return (
    <div className="card" style={{ textAlign: 'center', padding: '40px 16px', borderStyle: 'dashed' }}>
      <h3>{title}</h3>
      <p className="muted" style={{ margin: '4px auto 16px', maxWidth: '40ch' }}>{body}</p>
      {action}
    </div>
  );
}
