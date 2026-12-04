import { UserEntities } from '../entities/user.entities';
import { AdminActionType } from '../enums/admin-action-type.enum';
import { Role } from '../enums/role.enum';

/**
 * Permitted user attributes for administrative mutations.
 * Excludes password hashes and authentication secrets by design.
 */
export interface AdminUserMutationFields {
  email?: string;
  role?: Role;
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  location?: string | null;
  bio?: string | null;
  isActive?: boolean;
  isBlocked?: boolean;
}

/**
 * Sanitized accountability metadata recorded into AdminAction within the same transaction.
 * Callers must pass only concise, non-secret audit summaries in notes.
 */
export interface AdminActionAuditRecordInput {
  adminId: string;
  actionType: AdminActionType;
  notes?: string | null;
}

export interface ExecuteAdminUserMutationParams {
  targetUserId: string;
  userUpdate: AdminUserMutationFields;
  revokeRefreshTokens?: boolean;
  revokedReason?: string;
  audit: AdminActionAuditRecordInput;
}

export interface IAdminUserManagementRepository {
  /**
   * Atomically updates a target user, optionally revokes all currently active
   * refresh tokens (revokedAt === null), and inserts an AdminAction audit record.
   */
  executeUserMutation(
    params: ExecuteAdminUserMutationParams,
  ): Promise<UserEntities>;
}

export const IAdminUserManagementRepository = Symbol(
  'IAdminUserManagementRepository',
);
