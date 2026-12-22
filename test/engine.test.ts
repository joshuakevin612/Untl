import { beforeEach, describe, expect, it } from 'vitest';
import { createRecord, dailyCheck, dashboard, dueForAgent, evaluateRecord, extendRecord, onIssueEvent, onVersionEvent, type Deps, type Jira } from '../src/engine';
import { MemoryStore } from '../src/store';
import type { Condition } from '../src/types';

class FakeJira implements Jira {
  issues = new Map<string, { done: boolean }>();
  versions = new Map<string, { released: boolean }>();
  activeUsers = new Set(['owner']);
  lead = 'lead';
  created: { summary: string; assignee: string; recordId: string }[] = [];
  labels = new Map<string, string>();
  comments: string[] = [];
  links: string[] = [];
  viewerCanSee = new Set<string>();
  n = 100;

  async conditionFacts(c: Condition) {
    if (c.type === 'issue') {
      const i = this.issues.get(c.issueKey);
      return i ? { exists: true, met: i.done } : { exists: false, met: false };
    }
    if (c.type === 'version') {
      const v = this.versions.get(c.versionId);
      return v ? { exists: true, met: v.released } : { exists: false, met: false };
    }
    return null;
  }
  async findCleanup(id: string) { return this.labels.get(id); }
  async isDone(k: string) { return this.issues.get(k)?.done ?? false; }
  async resolveAssignee(owner: string) { return this.activeUsers.has(owner) ? owner : this.lead; }
  async createCleanup(r: any, assignee: string) {
    await new Promise((res) => setTimeout(res, 5)); // widen the race window
    const key = `CLN-${++this.n}`;
    this.created.push({ summary: r.description, assignee, recordId: r.id });
    this.labels.set(r.id, key);
    this.issues.set(key, { done: false });
    return key;
  }
  async linkAndComment(r: any, key: string) { this.links.push(`${r.sourceIssueKey}->${key}`); this.comments.push(key); }
  async visibleIssueKeys(keys: string[]) { return new Set(keys.filter((k) => this.viewerCanSee.has(k))); }
}

let jira: FakeJira;
let deps: Deps;
let clock = new Date('2026-12-21T10:00:00Z');

const base = { sourceIssueKey: 'PAY-1', projectKey: 'PAY', description: 'Old payment API on', ownerAccountId: 'owner' };

beforeEach(() => {
  jira = new FakeJira();
  jira.viewerCanSee = new Set(['PAY-1', 'PAY-2']);
  clock = new Date('2026-12-21T10:00:00Z');
  deps = { store: new MemoryStore(), jira, now: () => clock };
});

describe('conditions', () => {
  it('1. linked issue Done creates one cleanup task, links, comments and assigns owner', async () => {
    jira.issues.set('PAY-120', { done: false });
    const r = await createRecord(deps, { ...base, condition: { type: 'issue', issueKey: 'PAY-120' }, backstopDate: '2027-03-01' }, 'owner');
    expect(r.state).toBe('Active');
    expect(jira.created).toHaveLength(0);

    jira.issues.get('PAY-120')!.done = true;
    await onIssueEvent(deps, 'PAY-120');
    const after = (await deps.store.get(r.id))!;
    expect(after.state).toBe('Due');
    expect(after.triggerReason).toBe('condition');
    expect(jira.created).toHaveLength(1);
    expect(jira.created[0].assignee).toBe('owner');
    expect(jira.links).toEqual(['PAY-1->CLN-101']);
    expect(jira.comments).toHaveLength(1);
  });

  it('2. fix version released creates the cleanup task', async () => {
    jira.versions.set('10', { released: false });
    const r = await createRecord(deps, { ...base, condition: { type: 'version', versionId: '10' }, backstopDate: '2027-03-01' }, 'owner');
    jira.versions.get('10')!.released = true;
    await onVersionEvent(deps, '10');
    expect((await deps.store.get(r.id))!.state).toBe('Due');
    expect(jira.created).toHaveLength(1);
  });

  it('3. backstop date passing creates the cleanup task via the daily check', async () => {
    const r = await createRecord(deps, { ...base, condition: { type: 'date' }, backstopDate: '2026-12-25' }, 'owner');
    await dailyCheck(deps);
    expect(jira.created).toHaveLength(0);
    clock = new Date('2026-12-25T00:30:00Z');
    await dailyCheck(deps);
    const after = (await deps.store.get(r.id))!;
    expect(after.state).toBe('Due');
    expect(after.triggerReason).toBe('backstop');
    expect(jira.created).toHaveLength(1);
  });

  it('finishing the cleanup task marks the record Removed', async () => {
    const r = await createRecord(deps, { ...base, condition: { type: 'date' }, backstopDate: '2026-12-20' }, 'owner');
    jira.issues.get('CLN-101')!.done = true;
    await onIssueEvent(deps, 'CLN-101');
    expect((await deps.store.get(r.id))!.state).toBe('Removed');
  });
});

describe('edge cases', () => {
  it('A. the same event arriving twice creates only one task', async () => {
    jira.issues.set('PAY-120', { done: true });
    const r = await createRecord(deps, { ...base, condition: { type: 'issue', issueKey: 'PAY-120' }, backstopDate: '2027-03-01' }, 'owner');
    // createRecord already fired once; now deliver the event twice, concurrently.
    await Promise.all([onIssueEvent(deps, 'PAY-120'), onIssueEvent(deps, 'PAY-120'), evaluateRecord(deps, r.id)]);
    expect(jira.created).toHaveLength(1);
  });

  it('A2. two separate invocations racing are stopped by the Jira-side guard', async () => {
    jira.issues.set('PAY-120', { done: false });
    const r = await createRecord(deps, { ...base, condition: { type: 'issue', issueKey: 'PAY-120' }, backstopDate: '2027-03-01' }, 'owner');
    jira.labels.set(r.id, 'CLN-999'); // another invocation already created it
    jira.issues.get('PAY-120')!.done = true;
    await evaluateRecord(deps, r.id);
    expect(jira.created).toHaveLength(0);
    expect((await deps.store.get(r.id))!.cleanupIssueKey).toBe('CLN-999');
  });

  it('B. a reopened blocking issue flags the record for review', async () => {
    jira.issues.set('PAY-120', { done: true });
    const r = await createRecord(deps, { ...base, condition: { type: 'issue', issueKey: 'PAY-120' }, backstopDate: '2027-03-01' }, 'owner');
    expect((await deps.store.get(r.id))!.needsReview).toBe(false);
    jira.issues.get('PAY-120')!.done = false;
    await onIssueEvent(deps, 'PAY-120');
    expect((await deps.store.get(r.id))!.needsReview).toBe(true);
  });

  it('C. a deleted blocking issue or version marks the condition broken', async () => {
    jira.issues.set('PAY-120', { done: false });
    jira.versions.set('10', { released: false });
    const a = await createRecord(deps, { ...base, condition: { type: 'issue', issueKey: 'PAY-120' }, backstopDate: '2027-03-01' }, 'owner');
    const b = await createRecord(deps, { ...base, condition: { type: 'version', versionId: '10' }, backstopDate: '2027-03-01' }, 'owner');
    jira.issues.delete('PAY-120');
    jira.versions.delete('10');
    await onIssueEvent(deps, 'PAY-120');
    await onVersionEvent(deps, '10');
    expect((await deps.store.get(a.id))!.conditionBroken).toBe(true);
    expect((await deps.store.get(b.id))!.conditionBroken).toBe(true);
    expect(jira.created).toHaveLength(0); // broken is flagged, never silently triggers
  });

  it('D. an inactive owner is replaced by the project lead', async () => {
    jira.activeUsers.clear();
    await createRecord(deps, { ...base, condition: { type: 'date' }, backstopDate: '2026-12-20' }, 'owner');
    expect(jira.created[0].assignee).toBe('lead');
  });

  it('E. a viewer without access sees nothing, in the dashboard or the agent answer', async () => {
    await createRecord(deps, { ...base, sourceIssueKey: 'PAY-2', condition: { type: 'date' }, backstopDate: '2026-12-20' }, 'owner');
    expect((await dueForAgent(deps, 'PAY'))).toHaveLength(1);
    jira.viewerCanSee.delete('PAY-2');
    const d = await dashboard(deps, 'PAY');
    expect(d.items).toHaveLength(0);
    expect(d.counts).toEqual({ active: 0, due: 0, overdue: 0, removed: 0 });
    expect(await dueForAgent(deps, 'PAY')).toEqual([]);
  });

  it('F. the agent answer works without a project and with a status filter', async () => {
    await createRecord(deps, { ...base, sourceIssueKey: 'PAY-2', condition: { type: 'date' }, backstopDate: '2026-12-20' }, 'owner');
    const all = await dueForAgent(deps, undefined);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ issue: 'PAY-2', endsWhen: 'a set date', project: 'PAY' });
    expect(await dueForAgent(deps, 'PAY', 'active')).toEqual([]);
    expect(await dueForAgent(deps, 'OTHER')).toEqual([]);
  });
});

describe('extensions', () => {
  it('require a reason and a later date, and are logged', async () => {
    const r = await createRecord(deps, { ...base, condition: { type: 'date' }, backstopDate: '2026-12-30' }, 'owner');
    await expect(extendRecord(deps, r.id, 'owner', '', '2027-02-01')).rejects.toThrow(/reason/);
    await expect(extendRecord(deps, r.id, 'owner', 'Vendor delayed', '2026-12-25')).rejects.toThrow(/later/);
    const ok = await extendRecord(deps, r.id, 'owner', 'Vendor delayed', '2027-02-01');
    expect(ok.backstopDate).toBe('2027-02-01');
    expect(ok.extensions).toEqual([expect.objectContaining({ by: 'owner', reason: 'Vendor delayed', from: '2026-12-30', to: '2027-02-01' })]);
    const d = await dashboard(deps, 'PAY');
    expect(d.mostExtended[0].id).toBe(r.id);
  });
});
