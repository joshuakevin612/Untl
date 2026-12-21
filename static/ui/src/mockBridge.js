// Local stand-in for @forge/bridge so the UI can be developed and tested outside Jira.
// Used only with `vite --mode mock` (see vite.config.js). Add ?ctx=issue, ?fail=network|forbidden|crash to the URL.
const q = new URLSearchParams(location.search);
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const iso = (n) => new Date(Date.now() + n * 86400000).toISOString();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let seq = 10;
let records = [
  { id: 'r1', sourceIssueKey: 'PAY-88', projectKey: 'PAY', description: 'Hardcoded pricing flag on checkout', ownerAccountId: 'me', condition: { type: 'date' }, backstopDate: day(-4), state: 'Active', needsReview: false, conditionBroken: false, metSeen: false, extensions: [{ at: iso(-40), by: 'me', reason: 'Design not final', from: day(-44), to: day(-24) }, { at: iso(-20), by: 'me', reason: 'Waiting on pricing review', from: day(-24), to: day(-4) }], createdAt: iso(-60), createdBy: 'me' },
  { id: 'r2', sourceIssueKey: 'PAY-101', projectKey: 'PAY', description: 'Old payment API stays on', ownerAccountId: 'me', condition: { type: 'issue', issueKey: 'PAY-120' }, backstopDate: day(12), state: 'Due', triggerReason: 'condition', cleanupIssueKey: 'PAY-131', needsReview: false, conditionBroken: false, metSeen: true, extensions: [], createdAt: iso(-30), createdBy: 'me' },
  { id: 'r3', sourceIssueKey: 'PAY-77', projectKey: 'PAY', description: 'Contractor admin access', ownerAccountId: 'me', condition: { type: 'version', versionId: '10004' }, backstopDate: day(21), state: 'Active', needsReview: true, conditionBroken: false, metSeen: true, extensions: [], createdAt: iso(-12), createdBy: 'me' },
  { id: 'r4', sourceIssueKey: 'PAY-64', projectKey: 'PAY', description: 'Skip flaky e2e test: checkout-3ds', ownerAccountId: 'me', condition: { type: 'issue', issueKey: 'PAY-90' }, backstopDate: day(40), state: 'Active', needsReview: false, conditionBroken: true, metSeen: false, extensions: [], createdAt: iso(-5), createdBy: 'me' },
  { id: 'r5', sourceIssueKey: 'PAY-50', projectKey: 'PAY', description: 'Disabled rate limiter in staging', ownerAccountId: 'me', condition: { type: 'date' }, backstopDate: day(-30), state: 'Removed', triggerReason: 'backstop', cleanupIssueKey: 'PAY-99', needsReview: false, conditionBroken: false, metSeen: false, extensions: [], createdAt: iso(-90), createdBy: 'me' },
];

const bucket = (r) => (r.state === 'Removed' ? 'removed' : day(0) > r.backstopDate ? 'overdue' : r.state === 'Due' ? 'due' : 'active');
const err = (m) => Object.assign(new Error(m));

const handlers = {
  async dashboard() {
    const items = records.map((r) => ({ ...r, bucket: bucket(r) }));
    const counts = { active: 0, due: 0, overdue: 0, removed: 0 };
    items.forEach((i) => counts[i.bucket]++);
    return { counts, items, mostExtended: items.filter((i) => i.extensions.length).sort((a, b) => b.extensions.length - a.extensions.length).slice(0, 5) };
  },
  async forIssue({ issueKey }) { return records.filter((r) => r.sourceIssueKey === issueKey).map((r) => ({ ...r, bucket: bucket(r) })); },
  async get({ id }) {
    const r = records.find((x) => x.id === id);
    if (!r) throw err('Record not found.');
    return { ...r, bucket: bucket(r) };
  },
  async create(p) {
    if (!p.description.trim()) throw err('Describe what is temporary.');
    const r = { id: 'r' + ++seq, ...p, state: 'Active', needsReview: false, conditionBroken: false, metSeen: false, extensions: [], createdAt: new Date().toISOString(), createdBy: 'me' };
    records = [r, ...records];
    return r;
  },
  async extend({ id, reason, newDate }) {
    const r = records.find((x) => x.id === id);
    if (!r) throw err('Record not found.');
    if (!reason || reason.trim().length < 5) throw err('A reason of at least 5 characters is required.');
    r.extensions = [...r.extensions, { at: new Date().toISOString(), by: 'me', reason, from: r.backstopDate, to: newDate }];
    r.backstopDate = newDate; r.needsReview = false;
    return r;
  },
  async seedDemo() { await sleep(600); return { created: 3 }; },
  async runCheck() { await sleep(400); return { ok: true }; },
};

export async function invoke(name, payload) {
  await sleep(250 + Math.random() * 300);
  if (q.get('fail') === 'network') throw err('Failed to fetch');
  if (q.get('fail') === 'forbidden') throw err('You cannot view that issue.');
  if (q.get('fail') === 'crash' && name === 'dashboard') return { counts: null };
  const h = handlers[name];
  if (!h) throw err('Unknown resolver ' + name);
  return structuredClone(await h(payload));
}

export const view = {
  async getContext() {
    const issue = q.get('ctx') === 'issue';
    return { accountId: 'me', extension: { project: { key: 'PAY' }, ...(issue ? { issue: { key: 'PAY-101' } } : {}) } };
  },
  theme: { enable: async () => {} },
};
