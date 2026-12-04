/**
 * Standardized action types for immutable AdminAction audit records.
 */
export const AdminActionType = {
  USER_ROLE_CHANGED: 'USER_ROLE_CHANGED',
  USER_BLOCKED: 'USER_BLOCKED',
  USER_UNBLOCKED: 'USER_UNBLOCKED',
  USER_DEACTIVATED: 'USER_DEACTIVATED',
  USER_PROFILE_UPDATED: 'USER_PROFILE_UPDATED',
} as const;

export type AdminActionType =
  | (typeof AdminActionType)[keyof typeof AdminActionType]
  | (string & {});
