import { Test, TestingModule } from '@nestjs/testing';
import { ApplicationValidationError } from '../../application/errors/application.errors';
import { UserEntities } from '../../domain/entities/user.entities';
import { AdminActionType } from '../../domain/enums/admin-action-type.enum';
import { Role } from '../../domain/enums/role.enum';
import { PrismaService } from '../prisma/prisma.service';
import { PrismaAdminUserManagementRepository } from './prisma-admin-user-management.repository';

describe('PrismaAdminUserManagementRepository', () => {
  let repository: PrismaAdminUserManagementRepository;
  let mockTx: {
    user: { update: jest.Mock };
    refreshToken: { updateMany: jest.Mock };
    adminAction: { create: jest.Mock };
  };
  let prismaService: {
    $transaction: jest.Mock;
  };

  const baseUpdatedRecord = {
    id: 'target-user-1',
    email: 'target@example.com',
    passwordHash: '$2b$10$secretHash',
    roleId: 'role-uuid-2',
    firstName: 'Alex',
    lastName: 'Worker',
    phone: '+15550001111',
    location: 'Austin, TX',
    bio: 'Reliable worker',
    avatarUrl: null,
    isVerified: true,
    isActive: true,
    isBlocked: false,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    role: {
      id: 'role-uuid-2',
      code: Role.RECRUITER,
      name: 'Recruiter',
      description: null,
      isSystem: true,
      isActive: true,
      isAssignableOnRegistration: true,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    },
  };

  beforeEach(async () => {
    mockTx = {
      user: { update: jest.fn() },
      refreshToken: { updateMany: jest.fn() },
      adminAction: { create: jest.fn() },
    };

    prismaService = {
      $transaction: jest.fn((cb: (tx: typeof mockTx) => unknown) => cb(mockTx)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PrismaAdminUserManagementRepository,
        { provide: PrismaService, useValue: prismaService },
      ],
    }).compile();

    repository = module.get<PrismaAdminUserManagementRepository>(
      PrismaAdminUserManagementRepository,
    );
  });

  it('updates user, revokes active refresh tokens, and inserts AdminAction atomically when revokeRefreshTokens is true', async () => {
    mockTx.user.update.mockResolvedValueOnce(baseUpdatedRecord);
    mockTx.refreshToken.updateMany.mockResolvedValueOnce({ count: 2 });
    mockTx.adminAction.create.mockResolvedValueOnce({ id: 'action-1' });

    const result = await repository.executeUserMutation({
      targetUserId: '  target-user-1  ',
      userUpdate: { role: Role.RECRUITER },
      revokeRefreshTokens: true,
      audit: {
        adminId: '  admin-user-1  ',
        actionType: AdminActionType.USER_ROLE_CHANGED,
        notes: '  {"previousRole":"WORKER","newRole":"RECRUITER"}  ',
      },
    });

    expect(prismaService.$transaction).toHaveBeenCalledTimes(1);
    expect(mockTx.user.update).toHaveBeenCalledWith({
      where: { id: 'target-user-1' },
      data: {
        role: {
          connect: { code: Role.RECRUITER },
        },
      },
      include: { role: true },
    });
    expect(mockTx.refreshToken.updateMany).toHaveBeenCalledWith({
      where: {
        userId: 'target-user-1',
        revokedAt: null,
      },
      data: {
        revokedAt: expect.any(Date),
        revokedReason: 'ADMIN_REVOKED',
      },
    });
    expect(mockTx.adminAction.create).toHaveBeenCalledWith({
      data: {
        adminId: 'admin-user-1',
        targetUserId: 'target-user-1',
        actionType: AdminActionType.USER_ROLE_CHANGED,
        notes: '{"previousRole":"WORKER","newRole":"RECRUITER"}',
      },
    });
    expect(result).toBeInstanceOf(UserEntities);
    expect(result.role).toBe(Role.RECRUITER);
  });

  it('skips refresh token revocation when revokeRefreshTokens is false or omitted', async () => {
    mockTx.user.update.mockResolvedValueOnce({
      ...baseUpdatedRecord,
      isBlocked: false,
      phone: null,
      role: { ...baseUpdatedRecord.role, code: Role.WORKER },
    });
    mockTx.adminAction.create.mockResolvedValueOnce({ id: 'action-2' });

    const result = await repository.executeUserMutation({
      targetUserId: 'target-user-1',
      userUpdate: { isBlocked: false, phone: null },
      revokeRefreshTokens: false,
      audit: {
        adminId: 'admin-user-1',
        actionType: AdminActionType.USER_UNBLOCKED,
        notes: '   ',
      },
    });

    expect(prismaService.$transaction).toHaveBeenCalledTimes(1);
    expect(mockTx.user.update).toHaveBeenCalledWith({
      where: { id: 'target-user-1' },
      data: { isBlocked: false, phone: null },
      include: { role: true },
    });
    expect(mockTx.refreshToken.updateMany).not.toHaveBeenCalled();
    expect(mockTx.adminAction.create).toHaveBeenCalledWith({
      data: {
        adminId: 'admin-user-1',
        targetUserId: 'target-user-1',
        actionType: AdminActionType.USER_UNBLOCKED,
        notes: null,
      },
    });
    expect(result.isBlocked).toBe(false);
    expect(result.phone).toBeNull();
  });

  it('stops transaction and propagates error when refreshToken.updateMany fails', async () => {
    mockTx.user.update.mockResolvedValueOnce({
      ...baseUpdatedRecord,
      isBlocked: true,
    });
    mockTx.refreshToken.updateMany.mockRejectedValueOnce(
      new Error('Token revocation DB failure'),
    );

    await expect(
      repository.executeUserMutation({
        targetUserId: 'target-user-1',
        userUpdate: { isBlocked: true },
        revokeRefreshTokens: true,
        audit: {
          adminId: 'admin-user-1',
          actionType: AdminActionType.USER_BLOCKED,
        },
      }),
    ).rejects.toThrow('Token revocation DB failure');

    expect(mockTx.adminAction.create).not.toHaveBeenCalled();
  });

  it('propagates error when adminAction.create fails', async () => {
    mockTx.user.update.mockResolvedValueOnce({
      ...baseUpdatedRecord,
      isActive: false,
    });
    mockTx.refreshToken.updateMany.mockResolvedValueOnce({ count: 1 });
    mockTx.adminAction.create.mockRejectedValueOnce(
      new Error('Audit write failure'),
    );

    await expect(
      repository.executeUserMutation({
        targetUserId: 'target-user-1',
        userUpdate: { isActive: false },
        revokeRefreshTokens: true,
        audit: {
          adminId: 'admin-user-1',
          actionType: AdminActionType.USER_DEACTIVATED,
        },
      }),
    ).rejects.toThrow('Audit write failure');
  });

  it('rejects missing targetUserId, adminId, actionType, or empty userUpdate before opening transaction', async () => {
    await expect(
      repository.executeUserMutation({
        targetUserId: '  ',
        userUpdate: { isBlocked: true },
        audit: {
          adminId: 'admin-user-1',
          actionType: AdminActionType.USER_BLOCKED,
        },
      }),
    ).rejects.toThrow(ApplicationValidationError);

    await expect(
      repository.executeUserMutation({
        targetUserId: 'target-user-1',
        userUpdate: { isBlocked: true },
        audit: {
          adminId: '',
          actionType: AdminActionType.USER_BLOCKED,
        },
      }),
    ).rejects.toThrow(ApplicationValidationError);

    await expect(
      repository.executeUserMutation({
        targetUserId: 'target-user-1',
        userUpdate: { isBlocked: true },
        audit: {
          adminId: 'admin-user-1',
          actionType: ' ',
        },
      }),
    ).rejects.toThrow(ApplicationValidationError);

    await expect(
      repository.executeUserMutation({
        targetUserId: 'target-user-1',
        userUpdate: {},
        audit: {
          adminId: 'admin-user-1',
          actionType: AdminActionType.USER_PROFILE_UPDATED,
        },
      }),
    ).rejects.toThrow(ApplicationValidationError);

    expect(prismaService.$transaction).not.toHaveBeenCalled();
  });
});
