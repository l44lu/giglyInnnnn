import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { loadE2EEnvironment } from '../../../test/helpers/e2e-safety-guard';
import { AdminActionType } from '../../domain/enums/admin-action-type.enum';
import { Role } from '../../domain/enums/role.enum';
import { PrismaService } from '../prisma/prisma.service';
import { PrismaAdminUserManagementRepository } from './prisma-admin-user-management.repository';

describe('PrismaAdminUserManagementRepository Atomic Persistence (Integration)', () => {
  jest.setTimeout(30000);

  let prismaService: PrismaService;
  let repository: PrismaAdminUserManagementRepository;
  let adminUserId: string;
  let workerRoleId: string;
  let recruiterRoleId: string;
  const createdUserIds: string[] = [];

  async function createTestUser(roleCode: Role): Promise<{
    id: string;
    email: string;
    roleId: string;
  }> {
    const role = await prismaService.appRole.findUnique({
      where: { code: roleCode },
    });
    if (!role) {
      throw new Error(`Prerequisite AppRole missing for code "${roleCode}"`);
    }

    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const created = await prismaService.user.create({
      data: {
        email: `admin-tx-int-${roleCode.toLowerCase()}-${suffix}@example.com`,
        passwordHash: '$2b$10$testHashNotForLogin000000000000000000000000000',
        roleId: role.id,
        firstName: 'Integration',
        lastName: 'Subject',
        isActive: true,
        isBlocked: false,
      },
    });
    createdUserIds.push(created.id);
    return { id: created.id, email: created.email, roleId: created.roleId };
  }

  async function createRefreshToken(
    userId: string,
    options?: { revokedAt?: Date | null; revokedReason?: string | null },
  ) {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    return prismaService.refreshToken.create({
      data: {
        userId,
        tokenHash: `sha256-int-token-${suffix}`,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        revokedAt: options?.revokedAt ?? null,
        revokedReason: options?.revokedReason ?? null,
      },
    });
  }

  beforeAll(async () => {
    // Enforce fail-closed isolation strictly targeting gigly_test via backend/.env.test
    loadE2EEnvironment();

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [PrismaService, PrismaAdminUserManagementRepository],
    }).compile();

    prismaService = moduleRef.get<PrismaService>(PrismaService);
    repository = moduleRef.get<PrismaAdminUserManagementRepository>(
      PrismaAdminUserManagementRepository,
    );
    await prismaService.onModuleInit();

    const workerRole = await prismaService.appRole.findUnique({
      where: { code: Role.WORKER },
    });
    const recruiterRole = await prismaService.appRole.findUnique({
      where: { code: Role.RECRUITER },
    });
    if (!workerRole || !recruiterRole) {
      throw new Error('Prerequisite WORKER and RECRUITER AppRole rows missing');
    }
    workerRoleId = workerRole.id;
    recruiterRoleId = recruiterRole.id;

    const actingAdmin = await createTestUser(Role.ADMIN);
    adminUserId = actingAdmin.id;
  });

  afterAll(async () => {
    try {
      if (createdUserIds.length > 0) {
        // Delete AdminAction rows first due to AdminAction_adminId_fkey (ON DELETE RESTRICT)
        await prismaService.adminAction.deleteMany({
          where: {
            OR: [
              { adminId: { in: createdUserIds } },
              { targetUserId: { in: createdUserIds } },
            ],
          },
        });
        await prismaService.refreshToken.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prismaService.user.deleteMany({
          where: { id: { in: createdUserIds } },
        });
      }
    } finally {
      await prismaService.$disconnect();
    }
  });

  it('persists role update, revokes active tokens without altering pre-revoked tokens, and inserts AdminAction', async () => {
    const target = await createTestUser(Role.WORKER);
    const activeToken = await createRefreshToken(target.id);
    const preRevokedAt = new Date('2026-01-01T00:00:00.000Z');
    const priorRevokedToken = await createRefreshToken(target.id, {
      revokedAt: preRevokedAt,
      revokedReason: 'ROTATED',
    });

    const notes = JSON.stringify({
      previousRole: Role.WORKER,
      newRole: Role.RECRUITER,
    });

    const result = await repository.executeUserMutation({
      targetUserId: target.id,
      userUpdate: { role: Role.RECRUITER },
      revokeRefreshTokens: true,
      audit: {
        adminId: adminUserId,
        actionType: AdminActionType.USER_ROLE_CHANGED,
        notes,
      },
    });

    expect(result.role).toBe(Role.RECRUITER);

    const dbUser = await prismaService.user.findUnique({
      where: { id: target.id },
      include: { role: true },
    });
    expect(dbUser?.roleId).toBe(recruiterRoleId);
    expect(dbUser?.role.code).toBe(Role.RECRUITER);

    const dbActiveToken = await prismaService.refreshToken.findUnique({
      where: { id: activeToken.id },
    });
    expect(dbActiveToken?.revokedAt).not.toBeNull();
    expect(dbActiveToken?.revokedReason).toBe('ADMIN_REVOKED');

    const dbPriorToken = await prismaService.refreshToken.findUnique({
      where: { id: priorRevokedToken.id },
    });
    expect(dbPriorToken?.revokedAt?.toISOString()).toBe(
      preRevokedAt.toISOString(),
    );
    expect(dbPriorToken?.revokedReason).toBe('ROTATED');

    const actions = await prismaService.adminAction.findMany({
      where: { targetUserId: target.id },
    });
    expect(actions).toHaveLength(1);
    expect(actions[0].adminId).toBe(adminUserId);
    expect(actions[0].targetUserId).toBe(target.id);
    expect(actions[0].actionType).toBe(AdminActionType.USER_ROLE_CHANGED);
    expect(actions[0].notes).toBe(notes);
    expect(actions[0].createdAt).toBeInstanceOf(Date);
  });

  it('revokes multiple active refresh sessions atomically on block and deactivation', async () => {
    const blockedTarget = await createTestUser(Role.WORKER);
    const blockTok1 = await createRefreshToken(blockedTarget.id);
    const blockTok2 = await createRefreshToken(blockedTarget.id);

    await repository.executeUserMutation({
      targetUserId: blockedTarget.id,
      userUpdate: { isBlocked: true },
      revokeRefreshTokens: true,
      audit: {
        adminId: adminUserId,
        actionType: AdminActionType.USER_BLOCKED,
        notes: JSON.stringify({ previousIsBlocked: false, newIsBlocked: true }),
      },
    });

    const activeAfterBlock = await prismaService.refreshToken.count({
      where: { userId: blockedTarget.id, revokedAt: null },
    });
    expect(activeAfterBlock).toBe(0);
    const blockTokens = await prismaService.refreshToken.findMany({
      where: { id: { in: [blockTok1.id, blockTok2.id] } },
    });
    expect(blockTokens.every((t) => t.revokedReason === 'ADMIN_REVOKED')).toBe(
      true,
    );

    const deactivateTarget = await createTestUser(Role.WORKER);
    await createRefreshToken(deactivateTarget.id);

    await repository.executeUserMutation({
      targetUserId: deactivateTarget.id,
      userUpdate: { isActive: false },
      revokeRefreshTokens: true,
      audit: {
        adminId: adminUserId,
        actionType: AdminActionType.USER_DEACTIVATED,
        notes: JSON.stringify({ previousIsActive: true, newIsActive: false }),
      },
    });

    const dbDeactivated = await prismaService.user.findUnique({
      where: { id: deactivateTarget.id },
    });
    expect(dbDeactivated?.isActive).toBe(false);
    const activeAfterDeactivate = await prismaService.refreshToken.count({
      where: { userId: deactivateTarget.id, revokedAt: null },
    });
    expect(activeAfterDeactivate).toBe(0);
    const deactivateActions = await prismaService.adminAction.findMany({
      where: {
        targetUserId: deactivateTarget.id,
        actionType: AdminActionType.USER_DEACTIVATED,
      },
    });
    expect(deactivateActions).toHaveLength(1);
  });

  it('does not revoke active refresh sessions for non-revoking operations (unblock and profile update)', async () => {
    const target = await createTestUser(Role.WORKER);
    await prismaService.user.update({
      where: { id: target.id },
      data: { isBlocked: true },
    });
    const activeToken = await createRefreshToken(target.id);

    await repository.executeUserMutation({
      targetUserId: target.id,
      userUpdate: { isBlocked: false },
      revokeRefreshTokens: false,
      audit: {
        adminId: adminUserId,
        actionType: AdminActionType.USER_UNBLOCKED,
        notes: JSON.stringify({ previousIsBlocked: true, newIsBlocked: false }),
      },
    });

    const updatedEmail = `updated-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
    await repository.executeUserMutation({
      targetUserId: target.id,
      userUpdate: { firstName: 'Updated', email: updatedEmail, phone: null },
      revokeRefreshTokens: false,
      audit: {
        adminId: adminUserId,
        actionType: AdminActionType.USER_PROFILE_UPDATED,
        notes: JSON.stringify({
          updatedFields: ['email', 'firstName', 'phone'],
          emailChanged: true,
        }),
      },
    });

    const dbUser = await prismaService.user.findUnique({
      where: { id: target.id },
    });
    expect(dbUser?.isBlocked).toBe(false);
    expect(dbUser?.firstName).toBe('Updated');
    expect(dbUser?.email).toBe(updatedEmail);
    expect(dbUser?.phone).toBeNull();

    const dbToken = await prismaService.refreshToken.findUnique({
      where: { id: activeToken.id },
    });
    expect(dbToken?.revokedAt).toBeNull();
    expect(dbToken?.revokedReason).toBeNull();

    const actions = await prismaService.adminAction.findMany({
      where: { targetUserId: target.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(actions.map((a) => a.actionType)).toEqual([
      AdminActionType.USER_UNBLOCKED,
      AdminActionType.USER_PROFILE_UPDATED,
    ]);
  });

  it('rolls back both user update and token revocation in PostgreSQL when AdminAction insert fails FK constraint', async () => {
    const target = await createTestUser(Role.WORKER);
    const activeToken = await createRefreshToken(target.id);
    const nonExistentAdminId = 'a0000000-0000-4000-8000-000000000000';

    let caughtError: unknown;
    try {
      await repository.executeUserMutation({
        targetUserId: target.id,
        userUpdate: { role: Role.RECRUITER, isBlocked: true },
        revokeRefreshTokens: true,
        audit: {
          adminId: nonExistentAdminId,
          actionType: AdminActionType.USER_ROLE_CHANGED,
          notes: 'Should roll back on AdminAction FK failure',
        },
      });
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    const prismaError = caughtError as Prisma.PrismaClientKnownRequestError;
    expect(prismaError.code).toBe('P2003');
    expect(prismaError.message).toContain('AdminAction_adminId_fkey');

    // Verify PostgreSQL rolled back step 1 (user update)
    const dbUser = await prismaService.user.findUnique({
      where: { id: target.id },
    });
    expect(dbUser?.roleId).toBe(workerRoleId);
    expect(dbUser?.isBlocked).toBe(false);

    // Verify PostgreSQL rolled back step 2 (refresh token revocation)
    const dbToken = await prismaService.refreshToken.findUnique({
      where: { id: activeToken.id },
    });
    expect(dbToken?.revokedAt).toBeNull();
    expect(dbToken?.revokedReason).toBeNull();

    // Verify no orphan AdminAction rows exist
    const actions = await prismaService.adminAction.findMany({
      where: { targetUserId: target.id },
    });
    expect(actions).toHaveLength(0);
  });

  it('rolls back user update in PostgreSQL when refresh token revocation fails inside transaction', async () => {
    const target = await createTestUser(Role.WORKER);
    await createRefreshToken(target.id);

    const originalTransaction = prismaService.$transaction.bind(
      prismaService,
    ) as <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) => Promise<T>;
    const txSpy = jest
      .spyOn(prismaService, '$transaction')
      .mockImplementation(((
        fn: (tx: Prisma.TransactionClient) => Promise<unknown>,
      ) =>
        originalTransaction(async (tx) => {
          const wrappedTx = Object.create(tx) as Prisma.TransactionClient;
          wrappedTx.refreshToken = {
            ...tx.refreshToken,
            updateMany: jest
              .fn()
              .mockRejectedValueOnce(
                new Error('Simulated token revocation failure'),
              ),
          };
          return fn(wrappedTx);
        })) as typeof prismaService.$transaction);

    try {
      await expect(
        repository.executeUserMutation({
          targetUserId: target.id,
          userUpdate: { isBlocked: true },
          revokeRefreshTokens: true,
          audit: {
            adminId: adminUserId,
            actionType: AdminActionType.USER_BLOCKED,
          },
        }),
      ).rejects.toThrow('Simulated token revocation failure');
    } finally {
      txSpy.mockRestore();
    }

    const dbUser = await prismaService.user.findUnique({
      where: { id: target.id },
    });
    expect(dbUser?.isBlocked).toBe(false);

    const actions = await prismaService.adminAction.findMany({
      where: { targetUserId: target.id },
    });
    expect(actions).toHaveLength(0);
  });
});
