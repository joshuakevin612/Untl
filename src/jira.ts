import api, { route } from '@forge/api';
import type { Jira } from './engine';
import type { Condition, UntilRecord } from './types';

type Requester = typeof api.asApp;

const adf = (text: string) => ({
  type: 'doc',
  version: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

/** `viewer`: asUser for requests made on behalf of a person (permissions apply); asApp for events/daily. */
export function realJira(viewer: 'user' | 'app'): Jira {
  const app = api.asApp().requestJira;
  const asViewer = (viewer === 'user' ? api.asUser() : api.asApp()).requestJira;

  return {
    async conditionFacts(c: Condition) {
      if (c.type === 'issue') {
        const res = await app(route`/rest/api/3/issue/${c.issueKey}?fields=status`);
        if (res.status === 404) return { exists: false, met: false };
        if (!res.ok) throw new Error(`Jira ${res.status} reading ${c.issueKey}`);
        const j = await res.json();
        return { exists: true, met: j.fields?.status?.statusCategory?.key === 'done' };
      }
      if (c.type === 'version') {
        const res = await app(route`/rest/api/3/version/${c.versionId}`);
        if (res.status === 404) return { exists: false, met: false };
        if (!res.ok) throw new Error(`Jira ${res.status} reading version ${c.versionId}`);
        const j = await res.json();
        return { exists: true, met: j.released === true };
      }
      return null;
    },

    async findCleanup(recordId) {
      const jql = `labels = "until-${recordId}"`;
      const res = await app(route`/rest/api/3/search/jql?jql=${jql}&fields=summary&maxResults=1`);
      if (!res.ok) return undefined;
      const j = await res.json();
      return j.issues?.[0]?.key;
    },

    async isDone(key) {
      const res = await app(route`/rest/api/3/issue/${key}?fields=status`);
      if (!res.ok) return false;
      const j = await res.json();
      return j.fields?.status?.statusCategory?.key === 'done';
    },

    async resolveAssignee(ownerId, projectKey) {
      if (ownerId) {
        const u = await app(route`/rest/api/3/user?accountId=${ownerId}`);
        if (u.ok) {
          const j = await u.json();
          if (j.active) return ownerId;
        }
      }
      const p = await app(route`/rest/api/3/project/${projectKey}`);
      const j = await p.json();
      return j.lead?.accountId as string;
    },

    async createCleanup(r: UntilRecord, assignee) {
      const res = await app(route`/rest/api/3/issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            project: { key: r.projectKey },
            issuetype: { name: 'Task' },
            summary: `Remove temporary: ${r.description}`.slice(0, 250),
            description: adf(
              `Created by Until. The temporary decision on ${r.sourceIssueKey} has ended: ${r.description}. Remove it, then mark this task Done.`,
            ),
            assignee: { accountId: assignee },
            labels: ['until', `until-${r.id}`],
          },
        }),
      });
      if (!res.ok) throw new Error(`Could not create cleanup task: ${res.status} ${await res.text()}`);
      return (await res.json()).key as string;
    },

    async linkAndComment(r, cleanupKey, assignee, reason) {
      // Both are best effort: the cleanup task already exists and is recorded.
      await app(route`/rest/api/3/issueLink`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: { name: 'Relates' },
          inwardIssue: { key: r.sourceIssueKey },
          outwardIssue: { key: cleanupKey },
        }),
      }).catch(() => undefined);
      await app(route`/rest/api/3/issue/${r.sourceIssueKey}/comment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body: adf(`Until: ${reason}. Created ${cleanupKey} and assigned it to the owner (or project lead if the owner is inactive).`),
        }),
      }).catch(() => undefined);
      void assignee;
    },

    async visibleIssueKeys(keys) {
      const out = new Set<string>();
      for (let i = 0; i < keys.length; i += 50) {
        const jql = `key in (${keys.slice(i, i + 50).join(',')})`;
        const res = await asViewer(route`/rest/api/3/search/jql?jql=${jql}&fields=summary&maxResults=100`);
        if (!res.ok) continue; // fail closed: reveal nothing
        const j = await res.json();
        for (const is of j.issues ?? []) out.add(is.key);
      }
      return out;
    },
  };
}

export type { Requester };
