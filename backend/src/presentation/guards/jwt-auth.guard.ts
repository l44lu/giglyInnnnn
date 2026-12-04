import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { IUserRepository } from '../../domain/repositories/user.repository.interface';
import {
  ITokenService,
  InvalidTokenError,
  AccessTokenPayload,
} from '../../domain/services/token.service.interface';
import { AuthCookieService } from '../auth/services/auth-cookie.service';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

export const AUTH_COMPLETED_KEY = Symbol('GIGLY_AUTH_COMPLETED');

export interface AuthenticatedUserPayload {
  sub: string;
  email: string;
  role: 'ADMIN' | 'WORKER' | 'RECRUITER';
}

declare module 'express' {
  interface Request {
    [AUTH_COMPLETED_KEY]?: boolean;
    user?: {
      id: string;
      email: string;
      role: 'ADMIN' | 'WORKER' | 'RECRUITER';
    };
  }
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(ITokenService)
    private readonly tokenService: ITokenService,
    @Inject(IUserRepository)
    private readonly userRepository: IUserRepository,
    private readonly authCookieService: AuthCookieService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();

    // 1. Idempotency: prevent duplicate authentication when global and local guards both execute
    if (request[AUTH_COMPLETED_KEY] === true) {
      return true;
    }

    // 2. Explicit public opt-out: bypass access-token authentication if handler or controller is @Public()
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    // 3. Extract access token from httpOnly cookie
    const cookieToken = this.authCookieService.getAccessToken(request);

    if (
      !cookieToken ||
      typeof cookieToken !== 'string' ||
      !cookieToken.trim()
    ) {
      throw new UnauthorizedException('Authentication token is missing');
    }

    const token = cookieToken.trim();

    // 4. Verify access token cryptographically
    let payload: AccessTokenPayload;
    try {
      payload = await this.tokenService.verifyAccessToken(token);
    } catch (error) {
      if (error instanceof InvalidTokenError) {
        throw new UnauthorizedException('Invalid or expired token');
      }
      throw error;
    }

    // 5. Account status check (9.4): Resolve current user in real time from database
    const user = await this.userRepository.findById(payload.sub);

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    if (!user.canAuthenticate()) {
      throw new UnauthorizedException('User account is inactive or blocked');
    }

    // 6. Attach authenticated user info and safe internal completion marker to request
    request.user = {
      id: user.id,
      email: user.email,
      role: user.role,
    };
    request[AUTH_COMPLETED_KEY] = true;

    return true;
  }
}
