export type Condition =
  | { type: 'issue'; issueKey: string }
  | { type: 'version'; versionId: string }
  | { type: 'date' };

export interface Extension {
  at: string;
  by: string;
  reason: string;
  from: string;
  to: string;
}

export type RecordState = 'Active' | 'Due' | 'Removed';

export interface UntilRecord {
  id: string;
  sourceIssueKey: string;
  projectKey: string;
  description: string;
  ownerAccountId: string;
  condition: Condition;
  /** YYYY-MM-DD */
  backstopDate: string;
  state: RecordState;
  /** Blocking issue/version was un-done after the condition had been met. */
  needsReview: boolean;
  /** Blocking issue/version no longer exists. */
  conditionBroken: boolean;
  /** The condition has been seen met at least once. */
  metSeen: boolean;
  triggerReason?: 'condition' | 'backstop';
  cleanupIssueKey?: string;
  /** Soft lock held while a cleanup task is being created. */
  claimed?: boolean;
  extensions: Extension[];
  createdAt: string;
  createdBy: string;
}

export interface ConditionFacts {
  exists: boolean;
  met: boolean;
}
