import {
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { UpdateAdminUserUseCase } from './update-admin-user.use-case';
import { IUserRepository } from '../../../../domain/repositories/user.repository.interface';
import { IAdminUserManagementRepository } from '../../../../domain/repositories/admin-user-management.repository.interface';
import { AdminActionType } from '../../../../domain/enums/admin-action-type.enum';
import { UserEntities, Role } from '../../../../domain/entities/user.entities';
import { AdminUserResponseDto } from '../../../../application/dto/admin-user-management/admin-user.response.dto';
import { UpdateAdminUserInputDto } from '../../../../application/dto/admin-user-management/update-admin-user-input.dto';

describe('UpdateAdminUserUseCase', () => {
  let useCase: UpdateAdminUserUseCase;
  let userRepository: jest.Mocked<IUserRepository>;
  let adminUserManagementRepository: jest.Mocked<IAdminUserManagementRepository>;

  const callingAdminId = 'calling-admin-uuid';
  const targetUserId = 'target-user-123';

  const baseUser = new UserEntities({
    id: targetUserId,
    email: 'target@example.com',
    passWordHash: '$2b$10$hashedvalue',
    role: Role.WORKER,
    firstName: 'John',
    lastName: 'Doe',
    phone: '+15551234567',
    location: 'New York, NY',
    bio: 'Software developer',
    isActive: true,
    isBlocked: false,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  });

  beforeEach(() => {
    userRepository = {
      findById: jest.fn(),
      findByEmail: jest.fn(),
      findAll: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      updatePassword: jest.fn(),
    };

    adminUserManagementRepository = {
      executeUserMutation: jest.fn(),
    };

    useCase = new UpdateAdminUserUseCase(
      userRepository,
      adminUserManagementRepository,
    );
  });

  it('1. should successfully update a user with valid partial data and record USER_PROFILE_UPDATED audit', async () => {
    userRepository.findById.mockResolvedValueOnce(baseUser);

    const updatedEntity = new UserEntities({
      ...baseUser,
      firstName: 'Jane',
      lastName: 'Smith',
    });
    adminUserManagementRepository.executeUserMutation.mockResolvedValueOnce(
      updatedEntity,
    );

    const dto = new UpdateAdminUserInputDto({
      firstName: ' Jane ',
      lastName: ' Smith ',
    });

    const result = await useCase.execute(targetUserId, dto, callingAdminId);

    expect(
      adminUserManagementRepository.executeUserMutation,
    ).toHaveBeenCalledWith({
      targetUserId,
      userUpdate: { firstName: 'Jane', lastName: 'Smith' },
      revokeRefreshTokens: false,
      audit: {
        adminId: callingAdminId,
        actionType: AdminActionType.USER_PROFILE_UPDATED,
        notes: JSON.stringify({ changedFields: ['firstName', 'lastName'] }),
      },
    });
    expect(result).toBeInstanceOf(AdminUserResponseDto);
    expect(result.firstName).toBe('Jane');
    expect(result.lastName).toBe('Smith');
    expect(result.email).toBe('target@example.com');
  });

  it('2. should reject missing or blank currentAdminId with ForbiddenException', async () => {
    const dto = new UpdateAdminUserInputDto({ firstName: 'Test' });

    await expect(useCase.execute(targetUserId, dto, '')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(useCase.execute(targetUserId, dto, '   ')).rejects.toThrow(
      'Authenticated admin ID is required',
    );

    expect(userRepository.findById).not.toHaveBeenCalled();
    expect(
      adminUserManagementRepository.executeUserMutation,
    ).not.toHaveBeenCalled();
  });

  it('3. should call findById with the correct userId', async () => {
    userRepository.findById.mockResolvedValueOnce(baseUser);
    adminUserManagementRepository.executeUserMutation.mockResolvedValueOnce(
      new UserEntities({ ...baseUser, firstName: 'Test' }),
    );

    const dto = new UpdateAdminUserInputDto({ firstName: 'Test' });
    await useCase.execute(targetUserId, dto, callingAdminId);

    expect(userRepository.findById).toHaveBeenCalledTimes(1);
    expect(userRepository.findById).toHaveBeenCalledWith(targetUserId);
  });

  it('4. should send only changed allowed fields and record sanitized changedFields notes without sensitive values', async () => {
    userRepository.findById.mockResolvedValueOnce(baseUser);
    userRepository.findByEmail.mockResolvedValueOnce(null);
    adminUserManagementRepository.executeUserMutation.mockResolvedValueOnce(
      new UserEntities({
        ...baseUser,
        firstName: 'Updated',
        lastName: 'Name',
        email: 'new@example.com',
        phone: '+19995551234',
        location: 'Los Angeles, CA',
        bio: 'Updated bio',
      }),
    );

    const dto = new UpdateAdminUserInputDto({
      firstName: 'Updated',
      lastName: 'Name',
      email: 'new@example.com',
      phone: '+19995551234',
      location: 'Los Angeles, CA',
      bio: 'Updated bio',
    });

    await useCase.execute(targetUserId, dto, callingAdminId);

    const mutationCall =
      adminUserManagementRepository.executeUserMutation.mock.calls[0][0];
    expect(mutationCall).toEqual({
      targetUserId,
      userUpdate: {
        firstName: 'Updated',
        lastName: 'Name',
        email: 'new@example.com',
        phone: '+19995551234',
        location: 'Los Angeles, CA',
        bio: 'Updated bio',
      },
      revokeRefreshTokens: false,
      audit: {
        adminId: callingAdminId,
        actionType: AdminActionType.USER_PROFILE_UPDATED,
        notes: JSON.stringify({
          changedFields: [
            'firstName',
            'lastName',
            'email',
            'phone',
            'location',
            'bio',
          ],
        }),
      },
    });
    expect(mutationCall.audit.notes).not.toContain('new@example.com');
    expect(mutationCall.audit.notes).not.toContain('+19995551234');
    expect(mutationCall.audit.notes).not.toContain('Updated bio');
    expect(mutationCall.audit.notes).not.toContain(baseUser.passWordHash);
    expect(mutationCall.audit.notes).not.toContain(baseUser.email);
  });

  it('5. should not overwrite omitted fields with undefined', async () => {
    userRepository.findById.mockResolvedValueOnce(baseUser);
    adminUserManagementRepository.executeUserMutation.mockResolvedValueOnce(
      new UserEntities({ ...baseUser, firstName: 'OnlyThis' }),
    );

    const dto = new UpdateAdminUserInputDto({ firstName: 'OnlyThis' });
    await useCase.execute(targetUserId, dto, callingAdminId);

    const mutationCall =
      adminUserManagementRepository.executeUserMutation.mock.calls[0][0];
    expect(mutationCall.userUpdate).toEqual({ firstName: 'OnlyThis' });
    expect(mutationCall.userUpdate).not.toHaveProperty('lastName');
    expect(mutationCall.userUpdate).not.toHaveProperty('email');
    expect(mutationCall.userUpdate).not.toHaveProperty('phone');
    expect(mutationCall.userUpdate).not.toHaveProperty('location');
    expect(mutationCall.userUpdate).not.toHaveProperty('bio');
    expect(mutationCall.audit.notes).toBe(
      JSON.stringify({ changedFields: ['firstName'] }),
    );
  });

  it('6. should allow phone, location, and bio to be cleared with null and audit those changed fields', async () => {
    userRepository.findById.mockResolvedValueOnce(baseUser);

    const clearedEntity = new UserEntities({
      ...baseUser,
      phone: null,
      location: null,
      bio: null,
    });
    adminUserManagementRepository.executeUserMutation.mockResolvedValueOnce(
      clearedEntity,
    );

    const dto = new UpdateAdminUserInputDto({
      phone: null,
      location: null,
      bio: null,
    });

    await useCase.execute(targetUserId, dto, callingAdminId);

    expect(
      adminUserManagementRepository.executeUserMutation,
    ).toHaveBeenCalledWith({
      targetUserId,
      userUpdate: {
        phone: null,
        location: null,
        bio: null,
      },
      revokeRefreshTokens: false,
      audit: {
        adminId: callingAdminId,
        actionType: AdminActionType.USER_PROFILE_UPDATED,
        notes: JSON.stringify({
          changedFields: ['phone', 'location', 'bio'],
        }),
      },
    });
  });

  it('7. should throw NotFoundException when target user does not exist', async () => {
    userRepository.findById.mockResolvedValueOnce(null);

    const dto = new UpdateAdminUserInputDto({ firstName: 'Test' });

    await expect(
      useCase.execute('nonexistent-uuid', dto, callingAdminId),
    ).rejects.toThrow(NotFoundException);

    expect(userRepository.findById).toHaveBeenCalledWith('nonexistent-uuid');
    expect(
      adminUserManagementRepository.executeUserMutation,
    ).not.toHaveBeenCalled();
  });

  it('8. should succeed when email is changed and no conflicting user exists', async () => {
    userRepository.findById.mockResolvedValueOnce(baseUser);
    userRepository.findByEmail.mockResolvedValueOnce(null);

    const updatedEntity = new UserEntities({
      ...baseUser,
      email: 'new-unique@example.com',
    });
    adminUserManagementRepository.executeUserMutation.mockResolvedValueOnce(
      updatedEntity,
    );

    const dto = new UpdateAdminUserInputDto({
      email: 'new-unique@example.com',
    });
    const result = await useCase.execute(targetUserId, dto, callingAdminId);

    expect(userRepository.findByEmail).toHaveBeenCalledWith(
      'new-unique@example.com',
    );
    expect(result.email).toBe('new-unique@example.com');
    const mutationCall =
      adminUserManagementRepository.executeUserMutation.mock.calls[0][0];
    expect(mutationCall.audit.notes).toBe(
      JSON.stringify({ changedFields: ['email'] }),
    );
    expect(mutationCall.audit.notes).not.toContain('new-unique@example.com');
  });

  it('9. should throw ConflictException when email belongs to another user', async () => {
    const otherUser = new UserEntities({
      id: 'other-user-456',
      email: 'taken@example.com',
      role: Role.RECRUITER,
    });

    userRepository.findById.mockResolvedValueOnce(baseUser);
    userRepository.findByEmail.mockResolvedValueOnce(otherUser);

    const dto = new UpdateAdminUserInputDto({ email: 'taken@example.com' });

    await expect(
      useCase.execute(targetUserId, dto, callingAdminId),
    ).rejects.toThrow(ConflictException);

    userRepository.findById.mockResolvedValueOnce(baseUser);
    userRepository.findByEmail.mockResolvedValueOnce(otherUser);

    await expect(
      useCase.execute(targetUserId, dto, callingAdminId),
    ).rejects.toThrow('User with this email already exists');

    expect(
      adminUserManagementRepository.executeUserMutation,
    ).not.toHaveBeenCalled();
  });

  it('10. should treat submitting the same unchanged email as a no-op without calling executeUserMutation', async () => {
    userRepository.findById.mockResolvedValueOnce(baseUser);

    const dto = new UpdateAdminUserInputDto({ email: 'target@example.com' });
    const result = await useCase.execute(targetUserId, dto, callingAdminId);

    expect(result.email).toBe('target@example.com');
    expect(userRepository.findByEmail).not.toHaveBeenCalled();
    expect(
      adminUserManagementRepository.executeUserMutation,
    ).not.toHaveBeenCalled();
  });

  it('11. should return result mapped through AdminUserMapper and omit sensitive DTO fields', async () => {
    userRepository.findById.mockResolvedValueOnce(baseUser);

    const updatedEntity = new UserEntities({
      ...baseUser,
      bio: 'New bio text',
    });
    adminUserManagementRepository.executeUserMutation.mockResolvedValueOnce(
      updatedEntity,
    );

    const dto = new UpdateAdminUserInputDto({ bio: 'New bio text' });
    const result = await useCase.execute(targetUserId, dto, callingAdminId);

    expect(result).toBeInstanceOf(AdminUserResponseDto);
    expect(result.id).toBe(targetUserId);
    expect(result.email).toBe('target@example.com');
    expect(result.role).toBe(Role.WORKER);
    expect(result.bio).toBe('New bio text');
    expect(result.isActive).toBe(true);
    expect(result.isBlocked).toBe(false);
    expect(result.createdAt).toEqual(new Date('2026-01-01T00:00:00.000Z'));

    const rawResult = result as unknown as Record<string, unknown>;
    expect(rawResult.passwordHash).toBeUndefined();
    expect(rawResult.passWordHash).toBeUndefined();
    expect(rawResult.password).toBeUndefined();
  });

  it('12. should return existing user as no-op for empty DTO or unchanged trimmed field values without creating audit entries', async () => {
    userRepository.findById.mockResolvedValueOnce(baseUser);
    const emptyResult = await useCase.execute(
      targetUserId,
      new UpdateAdminUserInputDto(),
      callingAdminId,
    );

    expect(emptyResult).toBeInstanceOf(AdminUserResponseDto);
    expect(emptyResult.id).toBe(targetUserId);

    userRepository.findById.mockResolvedValueOnce(baseUser);
    const unchangedResult = await useCase.execute(
      targetUserId,
      new UpdateAdminUserInputDto({
        firstName: '  John  ',
        phone: ' +15551234567 ',
      }),
      callingAdminId,
    );

    expect(unchangedResult).toBeInstanceOf(AdminUserResponseDto);
    expect(unchangedResult.firstName).toBe('John');
    expect(
      adminUserManagementRepository.executeUserMutation,
    ).not.toHaveBeenCalled();
  });

  it('13. should audit only fields that actually differ when mixed with unchanged fields', async () => {
    userRepository.findById.mockResolvedValueOnce(baseUser);
    adminUserManagementRepository.executeUserMutation.mockResolvedValueOnce(
      new UserEntities({
        ...baseUser,
        email: 'changed@example.com',
        phone: '+19991112222',
      }),
    );
    userRepository.findByEmail.mockResolvedValueOnce(null);

    const dto = new UpdateAdminUserInputDto({
      firstName: 'John', // unchanged
      email: 'changed@example.com',
      phone: '+19991112222',
    });

    await useCase.execute(targetUserId, dto, callingAdminId);

    expect(
      adminUserManagementRepository.executeUserMutation,
    ).toHaveBeenCalledWith({
      targetUserId,
      userUpdate: {
        email: 'changed@example.com',
        phone: '+19991112222',
      },
      revokeRefreshTokens: false,
      audit: {
        adminId: callingAdminId,
        actionType: AdminActionType.USER_PROFILE_UPDATED,
        notes: JSON.stringify({ changedFields: ['email', 'phone'] }),
      },
    });
  });

  it('14. should not forward sensitive/privileged fields even if injected into the DTO object', async () => {
    userRepository.findById.mockResolvedValueOnce(baseUser);
    adminUserManagementRepository.executeUserMutation.mockResolvedValueOnce(
      new UserEntities({ ...baseUser, firstName: 'Legit' }),
    );

    const dto = new UpdateAdminUserInputDto({ firstName: 'Legit' });
    (dto as Record<string, unknown>).role = 'ADMIN';
    (dto as Record<string, unknown>).isActive = false;
    (dto as Record<string, unknown>).isBlocked = true;
    (dto as Record<string, unknown>).passwordHash = 'injected-hash';
    (dto as Record<string, unknown>).passWordHash = 'injected-hash';

    await useCase.execute(targetUserId, dto, callingAdminId);

    const mutationCall =
      adminUserManagementRepository.executeUserMutation.mock.calls[0][0];
    expect(mutationCall.userUpdate).toEqual({ firstName: 'Legit' });
    expect(mutationCall.userUpdate).not.toHaveProperty('role');
    expect(mutationCall.userUpdate).not.toHaveProperty('isActive');
    expect(mutationCall.userUpdate).not.toHaveProperty('isBlocked');
    expect(mutationCall.userUpdate).not.toHaveProperty('passwordHash');
    expect(mutationCall.userUpdate).not.toHaveProperty('passWordHash');
  });

  it('15. should trim string values before sending to the repository and not call findByEmail when email is omitted', async () => {
    userRepository.findById.mockResolvedValueOnce(baseUser);
    userRepository.findByEmail.mockResolvedValueOnce(null);

    const updatedEntity = new UserEntities({
      ...baseUser,
      firstName: 'Trimmed',
      email: 'trimmed@example.com',
      bio: 'Trimmed bio',
    });
    adminUserManagementRepository.executeUserMutation.mockResolvedValueOnce(
      updatedEntity,
    );

    const dto = new UpdateAdminUserInputDto({
      firstName: '  Trimmed  ',
      email: '  trimmed@example.com  ',
      bio: '  Trimmed bio  ',
    });

    await useCase.execute(targetUserId, dto, callingAdminId);

    expect(
      adminUserManagementRepository.executeUserMutation,
    ).toHaveBeenCalledWith({
      targetUserId,
      userUpdate: {
        firstName: 'Trimmed',
        email: 'trimmed@example.com',
        bio: 'Trimmed bio',
      },
      revokeRefreshTokens: false,
      audit: {
        adminId: callingAdminId,
        actionType: AdminActionType.USER_PROFILE_UPDATED,
        notes: JSON.stringify({ changedFields: ['firstName', 'email', 'bio'] }),
      },
    });

    userRepository.findByEmail.mockClear();
    userRepository.findById.mockResolvedValueOnce(baseUser);
    adminUserManagementRepository.executeUserMutation.mockResolvedValueOnce(
      new UserEntities({ ...baseUser, firstName: 'NoEmailCheck' }),
    );

    await useCase.execute(
      targetUserId,
      new UpdateAdminUserInputDto({ firstName: 'NoEmailCheck' }),
      callingAdminId,
    );

    expect(userRepository.findByEmail).not.toHaveBeenCalled();
  });

  it('16. should propagate persistence errors from executeUserMutation', async () => {
    userRepository.findById.mockResolvedValueOnce(baseUser);
    adminUserManagementRepository.executeUserMutation.mockRejectedValueOnce(
      new Error('Transactional profile update failed'),
    );

    await expect(
      useCase.execute(
        targetUserId,
        new UpdateAdminUserInputDto({ firstName: 'NewFirst' }),
        callingAdminId,
      ),
    ).rejects.toThrow('Transactional profile update failed');
  });
});
