import { bucket, decide, isoDay, validateExtension, type Bucket } from './rules';
import type { Store } from './store';
import type { Condition, ConditionFacts, UntilRecord } from './types';

/** Everything the engine needs from Jira. Real impl in jira.ts; fake in tests. */
export interface Jira {
  conditionFacts(c: Condition): Promise<ConditionFacts | null>;
  /** Existing cleanup task for a record (idempotency guard across invocations). */
  findCleanup(recordId: string): Promise<string | undefined>;
  isDone(issueKey: string): Promise<boolean>;
  /** Owner if active, otherwise the project lead. */
  resolveAssignee(ownerAccountId: string, projectKey: string): Promise<string>;
  createCleanup(r: UntilRecord, assigneeAccountId: string): Promise<string>;
  linkAndComment(r: UntilRecord, cleanupKey: string, assigneeAccountId: string, reason: string): Promise<void>;
  /** Subset of keys the current viewer may see. */
  visibleIssueKeys(keys: string[]): Promise<Set<string>>;
}

export interface Deps {
  store: Store;
  jira: Jira;
  now: () => Date;
}

// In-process mutex per record. The Jira-side findCleanup guard covers cross-invocation races.
const locks = new Map<string, Promise<unknown>>();
async function locked<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(id) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  locks.set(id, next.catch(() => undefined));
  return next;
}

export function newId(): string {
  return 'u' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export async function createRecord(
  deps: Deps,
  input: Pick<UntilRecord, 'sourceIssueKey' | 'projectKey' | 'description' | 'ownerAccountId' | 'condition' | 'backstopDate'>,
  createdBy: string,
): Promise<UntilRecord> {
  if (!input.description.trim()) throw new Error('Describe what is temporary.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.backstopDate)) throw new Error('A backstop date is required.');
  const r: UntilRecord = {
    ...input,
    id: newId(),
    state: 'Active',
    needsReview: false,
    conditionBroken: false,
    metSeen: false,
    extensions: [],
    createdAt: deps.now().toISOString(),
    createdBy,
  };
  await deps.store.put(r);
  // A condition that is already met should act immediately.
  await evaluateRecord(deps, r.id);
  return (await deps.store.get(r.id))!;
}

export function evaluateRecord(deps: Deps, id: string): Promise<void> {
  return locked(id, async () => {
    const { store, jira, now } = deps;
    let r = await store.get(id);
    if (!r || r.state === 'Removed') return;
    const today = isoDay(now());

    // Cleanup finished -> Removed (does not prove the code/access was actually removed).
    if (r.state === 'Due' && r.cleanupIssueKey && (await jira.isDone(r.cleanupIssueKey))) {
      await store.put({ ...r, state: 'Removed' });
      return;
    }

    const facts = r.condition.type === 'date' ? null : await jira.conditionFacts(r.condition);
    const d = decide(r, facts, today);
    r = { ...r, ...d.patch };

    if (d.trigger && !r.cleanupIssueKey) {
      // Guard 1: another invocation already created the task.
      const existing = await jira.findCleanup(r.id);
      if (existing) {
        r = { ...r, state: 'Due', triggerReason: d.reason, cleanupIssueKey: existing };
      } else {
        const assignee = await jira.resolveAssignee(r.ownerAccountId, r.projectKey);
        const key = await jira.createCleanup(r, assignee);
        r = { ...r, state: 'Due', triggerReason: d.reason, cleanupIssueKey: key };
        await store.put(r); // persist before the non-critical steps
        await jira.linkAndComment(r, key, assignee, d.reason === 'condition' ? 'its end condition was met' : 'its backstop date passed');
        return;
      }
    }
    await store.put(r);
  });
}

async function evaluateWhere(deps: Deps, pred: (r: UntilRecord) => boolean) {
  const rs = (await deps.store.all()).filter(pred);
  for (const r of rs) await evaluateRecord(deps, r.id);
}

export const onIssueEvent = (deps: Deps, issueKey: string) =>
  evaluateWhere(deps, (r) =>
    (r.condition.type === 'issue' && r.condition.issueKey === issueKey) || r.cleanupIssueKey === issueKey,
  );

export const onVersionEvent = (deps: Deps, versionId: string) =>
  evaluateWhere(deps, (r) => r.condition.type === 'version' && r.condition.versionId === versionId);

/** Daily backstop: dates, missed events, finished cleanups. */
export const dailyCheck = (deps: Deps) => evaluateWhere(deps, (r) => r.state !== 'Removed');

export async function extendRecord(deps: Deps, id: string, by: string, reason: string, newDate: string): Promise<UntilRecord> {
  return locked(id, async () => {
    const r = await deps.store.get(id);
    if (!r) throw new Error('Record not found.');
    const err = validateExtension(r, reason, newDate, isoDay(deps.now()));
    if (err) throw new Error(err);
    const next: UntilRecord = {
      ...r,
      backstopDate: newDate,
      needsReview: false,
      extensions: [...r.extensions, { at: deps.now().toISOString(), by, reason: reason.trim(), from: r.backstopDate, to: newDate }],
    };
    await deps.store.put(next);
    return next;
  });
}

/** Permission filter: a record is shown only to someone who can view its source issue. */
export async function visibleRecords(deps: Deps, records: UntilRecord[]): Promise<UntilRecord[]> {
  if (!records.length) return [];
  const keys = [...new Set(records.map((r) => r.sourceIssueKey))];
  const ok = await deps.jira.visibleIssueKeys(keys);
  return records.filter((r) => ok.has(r.sourceIssueKey));
}

export interface DashboardData {
  counts: Record<Bucket, number>;
  items: (UntilRecord & { bucket: Bucket })[];
  mostExtended: (UntilRecord & { bucket: Bucket })[];
}

export async function dashboard(deps: Deps, projectKey?: string): Promise<DashboardData> {
  const today = isoDay(deps.now());
  let rs = await deps.store.all();
  if (projectKey) rs = rs.filter((r) => r.projectKey === projectKey);
  rs = await visibleRecords(deps, rs);
  const items = rs.map((r) => ({ ...r, bucket: bucket(r, today) }));
  const counts: Record<Bucket, number> = { active: 0, due: 0, overdue: 0, removed: 0 };
  for (const i of items) counts[i.bucket]++;
  const mostExtended = items
    .filter((i) => i.extensions.length > 0)
    .sort((a, b) => b.extensions.length - a.extensions.length)
    .slice(0, 5);
  return { counts, items, mostExtended };
}

export type AgentStatus = 'attention' | 'due' | 'overdue' | 'active' | 'all';

/** What Rovo and MCP clients get: only records the asking user can see. Default is due plus overdue. */
export async function dueForAgent(deps: Deps, projectKey?: string, status: AgentStatus = 'attention') {
  const d = await dashboard(deps, projectKey || undefined);
  const today = isoDay(deps.now());
  const pick = (b: Bucket) => (status === 'all' ? b !== 'removed' : status === 'attention' ? b === 'due' || b === 'overdue' : b === status);
  return d.items
    .filter((i) => pick(i.bucket))
    .map((i) => ({
      issue: i.sourceIssueKey,
      project: i.projectKey,
      description: i.description,
      owner: i.ownerAccountId,
      status: i.bucket,
      endsWhen: i.condition.type === 'issue' ? `${i.condition.issueKey} is Done` : i.condition.type === 'version' ? `version ${i.condition.versionId} is released` : 'a set date',
      backstopDate: i.backstopDate,
      daysPastBackstop: Math.max(0, Math.round((Date.parse(today) - Date.parse(i.backstopDate)) / 86400000)),
      cleanupTask: i.cleanupIssueKey ?? null,
      needsReview: i.needsReview,
      conditionBroken: i.conditionBroken,
    }));
}
