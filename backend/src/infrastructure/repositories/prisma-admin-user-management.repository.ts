import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ApplicationValidationError } from '../../application/errors/application.errors';
import { UserEntities } from '../../domain/entities/user.entities';
import { Role } from '../../domain/enums/role.enum';
import {
  AdminUserMutationFields,
  ExecuteAdminUserMutationParams,
  IAdminUserManagementRepository,
} from '../../domain/repositories/admin-user-management.repository.interface';
import { PrismaService } from '../prisma/prisma.service';

const DEFAULT_ADMIN_REVOKED_REASON = 'ADMIN_REVOKED';

type UserWithRolePayload = Prisma.UserGetPayload<{
  include: {
    role: true;
  };
}>;

@Injectable()
export class PrismaAdminUserManagementRepository implements IAdminUserManagementRepository {
  constructor(private readonly prisma: PrismaService) {}

  async executeUserMutation(
    params: ExecuteAdminUserMutationParams,
  ): Promise<UserEntities> {
    const targetUserId = this.requireNonEmptyString(
      params.targetUserId,
      'targetUserId',
    );
    const adminId = this.requireNonEmptyString(
      params.audit?.adminId,
      'audit.adminId',
    );
    const actionType = this.requireNonEmptyString(
      params.audit?.actionType,
      'audit.actionType',
    );

    const updateData = this.buildUserUpdateData(params.userUpdate);
    if (Object.keys(updateData).length === 0) {
      throw new ApplicationValidationError(
        'userUpdate must contain at least one field to update',
      );
    }

    const normalizedNotes =
      typeof params.audit?.notes === 'string' &&
      params.audit.notes.trim() !== ''
        ? params.audit.notes.trim()
        : null;

    const shouldRevokeTokens = params.revokeRefreshTokens === true;
    const effectiveRevokedReason =
      typeof params.revokedReason === 'string' &&
      params.revokedReason.trim() !== ''
        ? params.revokedReason.trim()
        : DEFAULT_ADMIN_REVOKED_REASON;

    return this.prisma.$transaction(async (tx) => {
      // 1. Update the target user fields
      const updatedUser = await tx.user.update({
        where: { id: targetUserId },
        data: updateData,
        include: { role: true },
      });

      // 2. Revoke all currently active refresh tokens when required
      if (shouldRevokeTokens) {
        await tx.refreshToken.updateMany({
          where: {
            userId: targetUserId,
            revokedAt: null,
          },
          data: {
            revokedAt: new Date(),
            revokedReason: effectiveRevokedReason,
          },
        });
      }

      // 3. Insert immutable AdminAction audit record
      await tx.adminAction.create({
        data: {
          adminId,
          targetUserId,
          actionType,
          notes: normalizedNotes,
        },
      });

      return this.mapToDomain(updatedUser);
    });
  }

  private requireNonEmptyString(
    value: string | undefined,
    fieldName: string,
  ): string {
    if (typeof value !== 'string' || value.trim() === '') {
      throw new ApplicationValidationError(
        `${fieldName} must be a non-empty string`,
      );
    }
    return value.trim();
  }

  private buildUserUpdateData(
    userUpdate: AdminUserMutationFields | undefined,
  ): Prisma.UserUpdateInput {
    if (!userUpdate) {
      return {};
    }

    return {
      ...(userUpdate.email !== undefined && { email: userUpdate.email }),
      ...(userUpdate.firstName !== undefined && {
        firstName: userUpdate.firstName,
      }),
      ...(userUpdate.lastName !== undefined && {
        lastName: userUpdate.lastName,
      }),
      ...(userUpdate.phone !== undefined && { phone: userUpdate.phone }),
      ...(userUpdate.location !== undefined && {
        location: userUpdate.location,
      }),
      ...(userUpdate.bio !== undefined && { bio: userUpdate.bio }),
      ...(userUpdate.isActive !== undefined && {
        isActive: userUpdate.isActive,
      }),
      ...(userUpdate.isBlocked !== undefined && {
        isBlocked: userUpdate.isBlocked,
      }),
      ...(userUpdate.role !== undefined && {
        role: {
          connect: { code: userUpdate.role },
        },
      }),
    };
  }

  private mapToDomain(user: UserWithRolePayload): UserEntities {
    if (!user.role || !user.role.code) {
      throw new Error(`User ${user.id} has no associated role or role code`);
    }

    return new UserEntities({
      id: user.id,
      email: user.email,
      passWordHash: user.passwordHash,
      role: user.role.code as Role,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      location: user.location,
      bio: user.bio,
      avatarUrl: user.avatarUrl,
      isActive: user.isActive,
      isBlocked: user.isBlocked,
      createdAt: user.createdAt,
    });
  }
}
