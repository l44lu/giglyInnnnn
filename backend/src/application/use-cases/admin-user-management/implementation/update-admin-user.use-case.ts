import {
  Injectable,
  Inject,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { IUserRepository } from '../../../../domain/repositories/user.repository.interface';
import {
  AdminUserMutationFields,
  IAdminUserManagementRepository,
} from '../../../../domain/repositories/admin-user-management.repository.interface';
import { AdminActionType } from '../../../../domain/enums/admin-action-type.enum';
import { UserEntities } from '../../../../domain/entities/user.entities';
import { UpdateAdminUserInputDto } from '../../../dto/admin-user-management/update-admin-user-input.dto';
import { AdminUserResponseDto } from '../../../dto/admin-user-management/admin-user.response.dto';
import { AdminUserMapper } from '../../../mappers/admin-user-management.mapper';
import { IUpdateAdminUserUseCase } from '../interface/update-admin-user.use-case.interface';

const EDITABLE_STRING_FIELDS = ['firstName', 'lastName', 'email'] as const;
const EDITABLE_NULLABLE_FIELDS = ['phone', 'location', 'bio'] as const;

@Injectable()
export class UpdateAdminUserUseCase implements IUpdateAdminUserUseCase {
  constructor(
    @Inject(IUserRepository)
    private readonly userRepository: IUserRepository,
    @Inject(IAdminUserManagementRepository)
    private readonly adminUserManagementRepository: IAdminUserManagementRepository,
  ) {}

  async execute(
    userId: string,
    data: UpdateAdminUserInputDto,
    currentAdminId: string,
  ): Promise<AdminUserResponseDto> {
    // 1. Enforce authenticated admin identity
    if (!currentAdminId || !currentAdminId.trim()) {
      throw new ForbiddenException('Authenticated admin ID is required');
    }

    // 2. Find the target user
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    // 3. Build sanitized diff against current user state
    const { userUpdate, changedFields } = this.buildChangedFields(user, data);

    // 4. Validate email uniqueness only when email actually changed
    if (userUpdate.email !== undefined) {
      const existingUser = await this.userRepository.findByEmail(
        userUpdate.email,
      );
      if (existingUser && existingUser.id !== userId) {
        throw new ConflictException('User with this email already exists');
      }
    }

    // 5. No-op short-circuit: return existing user without mutating or auditing
    if (changedFields.length === 0) {
      return AdminUserMapper.toResponseDto(user);
    }

    // 6. Persist profile changes and AdminAction audit atomically (without revoking sessions)
    const updatedUser =
      await this.adminUserManagementRepository.executeUserMutation({
        targetUserId: userId,
        userUpdate,
        revokeRefreshTokens: false,
        audit: {
          adminId: currentAdminId,
          actionType: AdminActionType.USER_PROFILE_UPDATED,
          notes: JSON.stringify({ changedFields }),
        },
      });

    // 7. Map response
    return AdminUserMapper.toResponseDto(updatedUser);
  }

  private buildChangedFields(
    user: UserEntities,
    data: UpdateAdminUserInputDto,
  ): { userUpdate: AdminUserMutationFields; changedFields: string[] } {
    const userUpdate: AdminUserMutationFields = {};
    const changedFields: string[] = [];

    for (const field of EDITABLE_STRING_FIELDS) {
      const incoming = data[field];
      if (incoming !== undefined) {
        const normalized = incoming.trim();
        if (normalized !== user[field]) {
          userUpdate[field] = normalized;
          changedFields.push(field);
        }
      }
    }

    for (const field of EDITABLE_NULLABLE_FIELDS) {
      const incoming = data[field];
      if (incoming !== undefined) {
        const normalized = incoming === null ? null : incoming.trim();
        if (normalized !== user[field]) {
          userUpdate[field] = normalized;
          changedFields.push(field);
        }
      }
    }

    return { userUpdate, changedFields };
  }
}
