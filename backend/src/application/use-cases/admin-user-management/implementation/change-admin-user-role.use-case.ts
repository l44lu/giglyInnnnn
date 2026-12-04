import {
  Injectable,
  Inject,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { IUserRepository } from '../../../../domain/repositories/user.repository.interface';
import { IAdminUserManagementRepository } from '../../../../domain/repositories/admin-user-management.repository.interface';
import { AdminActionType } from '../../../../domain/enums/admin-action-type.enum';
import { ChangeAdminUserRoleInputDto } from '../../../dto/admin-user-management/change-admin-user-role-input.dto';
import { AdminUserResponseDto } from '../../../dto/admin-user-management/admin-user.response.dto';
import { AdminUserMapper } from '../../../mappers/admin-user-management.mapper';
import { IChangeAdminUserRoleUseCase } from '../interface/change-admin-user-role.use-case.interface';

@Injectable()
export class ChangeAdminUserRoleUseCase implements IChangeAdminUserRoleUseCase {
  constructor(
    @Inject(IUserRepository)
    private readonly userRepository: IUserRepository,
    @Inject(IAdminUserManagementRepository)
    private readonly adminUserManagementRepository: IAdminUserManagementRepository,
  ) {}

  async execute(
    userId: string,
    data: ChangeAdminUserRoleInputDto,
    currentAdminId: string,
  ): Promise<AdminUserResponseDto> {
    // 1. Enforce authenticated admin identity
    if (!currentAdminId || !currentAdminId.trim()) {
      throw new ForbiddenException('Authenticated admin ID is required');
    }

    // 2. Prevent self-role changes
    if (currentAdminId === userId) {
      throw new ForbiddenException('Admins cannot change their own role');
    }

    // 3. Find the target user
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    // 4. No-op check: if user already has the requested role, return unchanged without updating or auditing
    if (user.role === data.role) {
      return AdminUserMapper.toResponseDto(user);
    }

    // 5. Persist the role change, revoke active refresh tokens, and record AdminAction atomically
    const updatedUser =
      await this.adminUserManagementRepository.executeUserMutation({
        targetUserId: userId,
        userUpdate: { role: data.role },
        revokeRefreshTokens: true,
        revokedReason: 'ADMIN_REVOKED',
        audit: {
          adminId: currentAdminId,
          actionType: AdminActionType.USER_ROLE_CHANGED,
          notes: JSON.stringify({
            previousRole: user.role,
            newRole: data.role,
          }),
        },
      });

    // 6. Map to response DTO
    return AdminUserMapper.toResponseDto(updatedUser);
  }
}
