import Resolver from '@forge/resolver';
import { seedDemo } from './demo';
import {
  createRecord,
  dailyCheck,
  dashboard,
  dueForAgent,
  type AgentStatus,
  extendRecord,
  onIssueEvent,
  onVersionEvent,
  visibleRecords,
  type Deps,
} from './engine';
import { realJira } from './jira';
import { forgeStore } from './store';

async function deps(viewer: 'user' | 'app'): Promise<Deps> {
  return { store: await forgeStore(), jira: realJira(viewer), now: () => new Date() };
}

const resolver = new Resolver();

resolver.define('forIssue', async ({ payload }) => {
  const d = await deps('user');
  const all = (await d.store.all()).filter((r) => r.sourceIssueKey === payload.issueKey);
  return visibleRecords(d, all);
});

resolver.define('get', async ({ payload }) => {
  const d = await deps('user');
  const r = await d.store.get(payload.id);
  // Same answer for "missing" and "not allowed": reveals nothing.
  if (!r || !(await visibleRecords(d, [r])).length) throw new Error('Record not found.');
  return r;
});

resolver.define('create', async ({ payload, context }) => {
  const d = await deps('user');
  const visible = await d.jira.visibleIssueKeys([payload.sourceIssueKey]);
  if (!visible.has(payload.sourceIssueKey)) throw new Error('You cannot view that issue.');
  return createRecord(d, payload, context.accountId as string);
});

resolver.define('extend', async ({ payload, context }) => {
  const d = await deps('user');
  const r = await d.store.get(payload.id);
  if (!r || !(await visibleRecords(d, [r])).length) throw new Error('Record not found.');
  return extendRecord(d, payload.id, context.accountId as string, payload.reason, payload.newDate);
});

resolver.define('dashboard', async ({ payload }) => dashboard(await deps('user'), payload.projectKey));

resolver.define('seedDemo', async ({ payload, context }) =>
  seedDemo(await deps('app'), payload.projectKey, context.accountId as string),
);

resolver.define('runCheck', async () => {
  await dailyCheck(await deps('app'));
  return { ok: true };
});

export const handler = resolver.getDefinitions();

/** Jira events. Safe to receive the same event twice: evaluation is idempotent. */
export async function onEvent(event: any) {
  const type: string = event?.eventType ?? '';
  console.log('until event', type, event?.issue?.key ?? event?.version?.id);
  try {
    const d = await deps('app');
    if (type.includes(':issue')) {
      const key = event.issue?.key;
      if (key) await onIssueEvent(d, key);
    } else if (type.includes(':version')) {
      const id = event.version?.id;
      if (id) await onVersionEvent(d, String(id));
    }
  } catch (e) {
    console.error('until event failed', type, e);
    throw e;
  }
}

export async function daily() {
  console.log('until daily check');
  try {
    await dailyCheck(await deps('app'));
  } catch (e) {
    console.error('until daily failed', e);
    throw e;
  }
}

/** Rovo action and MCP tool. Runs as the asking user so the answer respects their permissions. */
export async function listDue(payload: { projectKey?: string; status?: string }, context?: any) {
  const raw = payload?.projectKey ?? context?.extension?.project?.key ?? '';
  const projectKey = String(raw).trim().toUpperCase() || undefined;
  const allowed = ['attention', 'due', 'overdue', 'active', 'all'];
  const status = (allowed.includes(String(payload?.status)) ? payload.status : 'attention') as AgentStatus;
  const items = await dueForAgent(await deps('user'), projectKey, status);
  return {
    count: items.length,
    project: projectKey ?? 'all projects you can see',
    filter: status === 'attention' ? 'due or overdue' : status,
    items,
    note: items.length ? 'Owners are Atlassian account IDs.' : 'Nothing matches that filter for projects and issues you can view.',
  };
}
