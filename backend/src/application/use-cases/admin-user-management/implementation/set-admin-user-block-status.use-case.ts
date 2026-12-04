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
import { ISetAdminUserBlockStatusUseCase } from '../interface/set-admin-user-block-status.use-case.interface';

@Injectable()
export class SetAdminUserBlockStatusUseCase implements ISetAdminUserBlockStatusUseCase {
  constructor(
    @Inject(IUserRepository)
    private readonly userRepository: IUserRepository,
    @Inject(IAdminUserManagementRepository)
    private readonly adminUserManagementRepository: IAdminUserManagementRepository,
  ) {}

  async execute(
    userId: string,
    isBlocked: boolean,
    currentAdminId: string,
  ): Promise<AdminUserResponseDto> {
    // 1. Enforce that authenticated admin ID is present and prevent self-blocking
    if (!currentAdminId || !currentAdminId.trim()) {
      throw new ForbiddenException('Authenticated admin ID is required');
    }

    if (currentAdminId === userId && isBlocked) {
      throw new ForbiddenException('Admins cannot block their own account');
    }

    // 2. Find target user
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    // 3. No-op check: if user already has the requested isBlocked status, return unchanged
    if (user.isBlocked === isBlocked) {
      return AdminUserMapper.toResponseDto(user);
    }

    // 4. Persist isBlocked, revoke active tokens when blocking, and record AdminAction atomically
    const updatedUser =
      await this.adminUserManagementRepository.executeUserMutation({
        targetUserId: userId,
        userUpdate: { isBlocked },
        revokeRefreshTokens: isBlocked,
        ...(isBlocked && { revokedReason: 'ADMIN_REVOKED' }),
        audit: {
          adminId: currentAdminId,
          actionType: isBlocked
            ? AdminActionType.USER_BLOCKED
            : AdminActionType.USER_UNBLOCKED,
          notes: JSON.stringify({
            previousIsBlocked: user.isBlocked,
            newIsBlocked: isBlocked,
          }),
        },
      });

    // 5. Map to safe AdminUserResponseDto
    return AdminUserMapper.toResponseDto(updatedUser);
  }
}
