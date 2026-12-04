import {
  Injectable,
  Inject,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { IUserRepository } from '../../../../domain/repositories/user.repository.interface';
import { IAdminUserManagementRepository } from '../../../../domain/repositories/admin-user-management.repository.interface';
import { AdminActionType } from '../../../../domain/enums/admin-action-type.enum';
import { AdminUserResponseDto } from '../../../dto/admin-user-management/admin-user.response.dto';
import { AdminUserMapper } from '../../../mappers/admin-user-management.mapper';
import { IDeactivateAdminUserUseCase } from '../interface/deactivate-admin-user.use-case.interface';

@Injectable()
export class DeactivateAdminUserUseCase implements IDeactivateAdminUserUseCase {
  constructor(
    @Inject(IUserRepository)
    private readonly userRepository: IUserRepository,
    @Inject(IAdminUserManagementRepository)
    private readonly adminUserManagementRepository: IAdminUserManagementRepository,
  ) {}

  async execute(
    userId: string,
    currentAdminId: string,
  ): Promise<AdminUserResponseDto> {
    // 1. Mandatory check for authenticated admin identity
    if (!currentAdminId || !currentAdminId.trim()) {
      throw new ForbiddenException('Authenticated admin ID is required');
    }

    // 2. Prevent self-deactivation
    if (currentAdminId === userId) {
      throw new ForbiddenException(
        'Admins cannot deactivate their own account',
      );
    }

    // 3. Look up target user
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    // 4. No-op short-circuit: if already deactivated, return early without mutation or revocation
    if (user.isActive === false) {
      return AdminUserMapper.toResponseDto(user);
    }

    // 5. Soft-delete user, revoke active refresh tokens, and record AdminAction atomically
    const updatedUser =
      await this.adminUserManagementRepository.executeUserMutation({
        targetUserId: userId,
        userUpdate: { isActive: false },
        revokeRefreshTokens: true,
        revokedReason: 'ADMIN_REVOKED',
        audit: {
          adminId: currentAdminId,
          actionType: AdminActionType.USER_DEACTIVATED,
          notes: JSON.stringify({
            previousIsActive: user.isActive,
            newIsActive: false,
          }),
        },
      });

    // 6. Return safe AdminUserResponseDto
    return AdminUserMapper.toResponseDto(updatedUser);
  }
}
