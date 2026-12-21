import type { ConditionFacts, UntilRecord } from './types';

export interface Decision {
  trigger: boolean;
  reason?: 'condition' | 'backstop';
  patch: Pick<UntilRecord, 'conditionBroken' | 'needsReview' | 'metSeen'>;
}

/** YYYY-MM-DD for a Date, in UTC. */
export function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * The single rules function shared by events, the daily job, the dashboard and Rovo.
 * Pure: given a record, what the condition looks like right now, and today's date,
 * decide whether to create the cleanup task and which flags to set.
 */
export function decide(r: UntilRecord, facts: ConditionFacts | null, today: string): Decision {
  const isDate = r.condition.type === 'date';
  const broken = !isDate && (!facts || !facts.exists);
  const met = !isDate && !!facts && facts.exists && facts.met;
  const datePassed = today >= r.backstopDate;

  // Condition was met before and is no longer: blocker reopened / version unreleased.
  const reopened = !isDate && !broken && r.metSeen && !met;

  const patch = {
    conditionBroken: broken,
    needsReview: r.needsReview || reopened,
    metSeen: r.metSeen || met,
  };

  if (r.state !== 'Active') return { trigger: false, patch };
  if (met) return { trigger: true, reason: 'condition', patch };
  if (datePassed) return { trigger: true, reason: 'backstop', patch };
  return { trigger: false, patch };
}

export type Bucket = 'active' | 'due' | 'overdue' | 'removed';

/** Dashboard bucket. Overdue = still not removed and the backstop date has passed. */
export function bucket(r: UntilRecord, today: string): Bucket {
  if (r.state === 'Removed') return 'removed';
  if (today > r.backstopDate) return 'overdue';
  return r.state === 'Due' ? 'due' : 'active';
}

export function validateExtension(r: UntilRecord, reason: string, newDate: string, today: string): string | null {
  if (!reason || reason.trim().length < 5) return 'A reason of at least 5 characters is required.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) return 'A new backstop date (YYYY-MM-DD) is required.';
  if (newDate <= today) return 'The new backstop date must be in the future.';
  if (newDate <= r.backstopDate && today <= r.backstopDate) return 'The new backstop date must be later than the current one.';
  if (r.state === 'Removed') return 'This record is already removed.';
  if (r.cleanupIssueKey) return `Cleanup task ${r.cleanupIssueKey} already exists; finish it instead of extending.`;
  return null;
}
