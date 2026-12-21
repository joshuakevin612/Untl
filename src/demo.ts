import api, { route } from '@forge/api';
import { createRecord, type Deps } from './engine';

const adf = (t: string) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] });

async function mk(projectKey: string, summary: string): Promise<string> {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { project: { key: projectKey }, issuetype: { name: 'Task' }, summary, description: adf('Demo data created by Until.') } }),
  });
  if (!res.ok) throw new Error(`Demo issue failed: ${res.status} ${await res.text()}`);
  return (await res.json()).key;
}

/** One-click demo: three temporary decisions covering the issue, version and date conditions. */
export async function seedDemo(deps: Deps, projectKey: string, accountId: string) {
  const blocker = await mk(projectKey, 'Demo: finish migration to new payment API');
  const src1 = await mk(projectKey, 'Demo: keep old payment API on until migration is done');
  const src2 = await mk(projectKey, 'Demo: hardcoded feature flag for the pricing page');
  const src3 = await mk(projectKey, 'Demo: extra admin access for contractor until release');

  const vres = await api.asApp().requestJira(route`/rest/api/3/project/${projectKey}`);
  const projectId = (await vres.json()).id;
  const v = await api.asApp().requestJira(route`/rest/api/3/version`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: `Demo ${Date.now() % 100000}`, projectId: Number(projectId) }),
  });
  const versionId = (await v.json()).id as string;

  const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const base = { projectKey, ownerAccountId: accountId };
  await createRecord(deps, { ...base, sourceIssueKey: src1, description: 'Old payment API stays on', condition: { type: 'issue', issueKey: blocker }, backstopDate: day(30) }, accountId);
  await createRecord(deps, { ...base, sourceIssueKey: src2, description: 'Hardcoded pricing flag', condition: { type: 'date' }, backstopDate: day(-3) }, accountId);
  await createRecord(deps, { ...base, sourceIssueKey: src3, description: 'Contractor admin access', condition: { type: 'version', versionId }, backstopDate: day(14) }, accountId);
  return { blocker, created: 3 };
}
