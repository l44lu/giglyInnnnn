import {
  Controller,
  Get,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { Public } from '../decorators/public.decorator';
import { Roles } from '../decorators/roles.decorator';
import { Role } from '../../domain/enums/role.enum';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';
import {
  ACCESS_TOKEN_COOKIE_NAME,
  AuthCookieService,
} from '../auth/services/auth-cookie.service';
import { ITokenService } from '../../domain/services/token.service.interface';
import { JwtTokenService } from '../../infrastructure/security/jwt-token.service';
import { IUserRepository } from '../../domain/repositories/user.repository.interface';
import { UserEntities } from '../../domain/entities/user.entities';
import { HttpExceptionFilter } from '../filters/http-exception.filter';
import { ResponseInterceptor } from '../interceptors/response.interceptor';

import { HealthController } from '../health/health.controller';
import { SkillsController } from '../skills/skills.controller';
import { JobPostingController } from '../job-posting/job-posting.controller';
import { AuthController } from '../auth/auth.controller';
import { WorkerProfileController } from '../worker/worker-profile.controller';
import { AdminUserManagementController } from '../admin/admin-user-management.controller';

import { IGetSkillsCatalogUseCase } from '../../application/use-cases/worker-profile/interface/get-skills-catalog.use-case.interface';
import { IGetWorkerSkillsUseCase } from '../../application/use-cases/worker-profile/interface/get-worker-skills.use-case.interface';
import { IUpdateWorkerSkillsUseCase } from '../../application/use-cases/worker-profile/interface/update-worker-skills.use-case.interface';
import { IGetJobCategoriesUseCase } from '../../application/use-cases/job-posting/interface/get-job-categories.use-case.interface';
import { IGetRecruiterProfileUseCase } from '../../application/use-cases/recruiter-profile/interface/get-recruiter-profile.use-case.interface';
import { ICreateDraftJobPostUseCase } from '../../application/use-cases/job-posting/interface/create-draft-job-post.use-case.interface';
import { IPublishJobPostUseCase } from '../../application/use-cases/job-posting/interface/publish-job-post.use-case.interface';
import { IGetRecruiterJobPostsUseCase } from '../../application/use-cases/job-posting/interface/get-recruiter-job-posts.use-case.interface';
import { IGetRecruiterJobPostByIdUseCase } from '../../application/use-cases/job-posting/interface/get-recruiter-job-post-by-id.use-case.interface';
import { IUpdateJobPostUseCase } from '../../application/use-cases/job-posting/interface/update-job-post.use-case.interface';
import { ITransitionJobPostStatusUseCase } from '../../application/use-cases/job-posting/interface/transition-job-post-status.use-case.interface';
import { IGetJobApplicationsUseCase } from '../../application/use-cases/job-posting/interface/get-job-applications.use-case.interface';
import { IShortlistJobApplicationUseCase } from '../../application/use-cases/job-posting/interface/shortlist-job-application.use-case.interface';
import { IAcceptJobApplicationUseCase } from '../../application/use-cases/job-posting/interface/accept-job-application.use-case.interface';
import { IRejectJobApplicationUseCase } from '../../application/use-cases/job-posting/interface/reject-job-application.use-case.interface';

import { ISendOtpUseCase } from '../../application/use-cases/auth/interface/send-otp.use-case.interface';
import { IVerifyOtpAndRegisterUseCase } from '../../application/use-cases/auth/interface/verify-otp-register.use-case.interface';
import { ILoginUseCase } from '../../application/use-cases/auth/interface/login.use-case.interface';
import { IRefreshUseCase } from '../../application/use-cases/auth/interface/refresh.use-case.interface';
import { ILogoutUseCase } from '../../application/use-cases/auth/interface/logout.use-case.interface';
import { IGetMeUseCase } from '../../application/use-cases/auth/interface/get-me.use-case.interface';
import { IForgotPasswordUseCase } from '../../application/use-cases/auth/interface/forgot-password.use-case.interface';
import { IVerifyPasswordResetOtpUseCase } from '../../application/use-cases/auth/interface/verify-password-reset-otp.use-case.interface';
import { IResetPasswordUseCase } from '../../application/use-cases/auth/interface/reset-password.use-case.interface';
import { IChangePasswordUseCase } from '../../application/use-cases/auth/interface/change-password.use-case.interface';

import { IGetWorkerProfileUseCase } from '../../application/use-cases/worker-profile/interface/get-worker-profile.use-case.interface';
import { IUpdateWorkerProfileUseCase } from '../../application/use-cases/worker-profile/interface/update-worker-profile.use-case.interface';
import { IUpdateWorkerPersonalProfileUseCase } from '../../application/use-cases/worker-profile/interface/update-worker-personal-profile.use-case.interface';
import { IUploadWorkerAvatarUseCase } from '../../application/use-cases/worker-profile/interface/upload-worker-avatar.use-case.interface';
import { IGetWorkerAvatarUseCase } from '../../application/use-cases/worker-profile/interface/get-worker-avatar.use-case.interface';
import { IRemoveWorkerAvatarUseCase } from '../../application/use-cases/worker-profile/interface/remove-worker-avatar.use-case.interface';

import { IListAdminUserUseCase } from '../../application/use-cases/admin-user-management/interface/list-admin-users.use-case.interface';
import { IGetAdminUserUseCase } from '../../application/use-cases/admin-user-management/interface/get-admin-user.use-case.interface';
import { IUpdateAdminUserUseCase } from '../../application/use-cases/admin-user-management/interface/update-admin-user.use-case.interface';
import { IChangeAdminUserRoleUseCase } from '../../application/use-cases/admin-user-management/interface/change-admin-user-role.use-case.interface';
import { ISetAdminUserBlockStatusUseCase } from '../../application/use-cases/admin-user-management/interface/set-admin-user-block-status.use-case.interface';
import { IDeactivateAdminUserUseCase } from '../../application/use-cases/admin-user-management/interface/deactivate-admin-user.use-case.interface';

@Controller('test-suite')
class TestUnadornedController {
  @Get('unadorned')
  unadorned() {
    return { message: 'unadorned-success' };
  }

  @Public()
  @Get('explicitly-public')
  explicitlyPublic() {
    return { message: 'public-success' };
  }

  @Get('worker-only')
  @Roles(Role.WORKER)
  workerOnly() {
    return { message: 'worker-only-success' };
  }

  @Get('admin-only')
  @Roles(Role.ADMIN)
  adminOnly() {
    return { message: 'admin-only-success' };
  }
}

describe('Default-Deny Authentication Architecture (Integration)', () => {
  let app: INestApplication;
  let tokenService: ITokenService;
  let userRepository: jest.Mocked<IUserRepository>;

  let workerToken: string;
  let adminToken: string;

  const workerUser = new UserEntities({
    id: '11111111-1111-4111-8111-111111111111',
    email: 'worker@example.com',
    passWordHash: 'hashed',
    role: Role.WORKER,
    firstName: 'Alex',
    lastName: 'Worker',
    isActive: true,
    isBlocked: false,
    createdAt: new Date(),
  });

  const adminUser = new UserEntities({
    id: '22222222-2222-4222-8222-222222222222',
    email: 'admin@example.com',
    passWordHash: 'hashed',
    role: Role.ADMIN,
    firstName: 'Alice',
    lastName: 'Admin',
    isActive: true,
    isBlocked: false,
    createdAt: new Date(),
  });

  beforeAll(async () => {
    const configMap: Record<string, string> = {
      JWT_SECRET: 'default-deny-secret-key-32chars!!',
      JWT_ISSUER: 'gigly-auth',
      JWT_AUDIENCE: 'gigly-app',
      JWT_EXPIRES_IN: '1h',
      JWT_REFRESH_EXPIRES_IN: '7d',
      NODE_ENV: 'test',
    };

    const configService = {
      get: jest.fn((key: string) => configMap[key]),
    } as unknown as ConfigService;

    const jwtService = new JwtService();
    tokenService = new JwtTokenService(jwtService, configService);

    workerToken = await tokenService.issueAccessToken({
      sub: workerUser.id,
      email: workerUser.email,
      role: workerUser.role,
    });

    adminToken = await tokenService.issueAccessToken({
      sub: adminUser.id,
      email: adminUser.email,
      role: adminUser.role,
    });

    const userMap = new Map<string, UserEntities>([
      [workerUser.id, workerUser],
      [adminUser.id, adminUser],
    ]);

    userRepository = {
      findById: jest.fn((id: string) =>
        Promise.resolve(userMap.get(id) ?? null),
      ),
      findByEmail: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      findAll: jest.fn(),
      updatePassword: jest.fn(),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [
        TestUnadornedController,
        HealthController,
        SkillsController,
        JobPostingController,
        AuthController,
        WorkerProfileController,
        AdminUserManagementController,
      ],
      providers: [
        { provide: ConfigService, useValue: configService },
        { provide: ITokenService, useValue: tokenService },
        { provide: IUserRepository, useValue: userRepository },
        AuthCookieService,
        Reflector,
        JwtAuthGuard,
        RolesGuard,
        {
          provide: APP_GUARD,
          useExisting: JwtAuthGuard,
        },
        {
          provide: APP_GUARD,
          useExisting: RolesGuard,
        },
        // Health
        // Skills
        {
          provide: IGetSkillsCatalogUseCase,
          useValue: {
            execute: jest
              .fn()
              .mockResolvedValue([{ id: 's1', name: 'Plumbing' }]),
          },
        },
        {
          provide: IGetWorkerSkillsUseCase,
          useValue: { execute: jest.fn().mockResolvedValue([]) },
        },
        {
          provide: IUpdateWorkerSkillsUseCase,
          useValue: { execute: jest.fn().mockResolvedValue([]) },
        },
        // Job Posting
        {
          provide: IGetJobCategoriesUseCase,
          useValue: {
            execute: jest
              .fn()
              .mockResolvedValue([{ id: 'c1', name: 'Logistics' }]),
          },
        },
        {
          provide: IGetRecruiterProfileUseCase,
          useValue: {
            execute: jest
              .fn()
              .mockResolvedValue({ id: 'rec-1', userId: 'user-rec' }),
          },
        },
        {
          provide: ICreateDraftJobPostUseCase,
          useValue: { execute: jest.fn() },
        },
        { provide: IPublishJobPostUseCase, useValue: { execute: jest.fn() } },
        {
          provide: IGetRecruiterJobPostsUseCase,
          useValue: {
            execute: jest.fn().mockResolvedValue({
              active: 0,
              drafts: 0,
              paused: 0,
              closed: 0,
              items: [],
            }),
          },
        },
        {
          provide: IGetRecruiterJobPostByIdUseCase,
          useValue: { execute: jest.fn() },
        },
        { provide: IUpdateJobPostUseCase, useValue: { execute: jest.fn() } },
        {
          provide: ITransitionJobPostStatusUseCase,
          useValue: { execute: jest.fn() },
        },
        {
          provide: IGetJobApplicationsUseCase,
          useValue: { execute: jest.fn() },
        },
        {
          provide: IShortlistJobApplicationUseCase,
          useValue: { execute: jest.fn() },
        },
        {
          provide: IAcceptJobApplicationUseCase,
          useValue: { execute: jest.fn() },
        },
        {
          provide: IRejectJobApplicationUseCase,
          useValue: { execute: jest.fn() },
        },
        // Auth
        {
          provide: ISendOtpUseCase,
          useValue: {
            execute: jest.fn().mockResolvedValue({ message: 'OTP sent' }),
          },
        },
        {
          provide: IVerifyOtpAndRegisterUseCase,
          useValue: {
            execute: jest.fn().mockResolvedValue({ user: { id: 'u1' } }),
          },
        },
        {
          provide: ILoginUseCase,
          useValue: {
            execute: jest
              .fn()
              .mockResolvedValue({ user: { id: 'u1' }, access_token: 'tok' }),
          },
        },
        {
          provide: IRefreshUseCase,
          useValue: {
            execute: jest.fn().mockResolvedValue({ access_token: 'new-tok' }),
          },
        },
        {
          provide: ILogoutUseCase,
          useValue: { execute: jest.fn().mockResolvedValue(undefined) },
        },
        {
          provide: IGetMeUseCase,
          useValue: {
            execute: jest
              .fn()
              .mockResolvedValue({ id: 'u1', email: 'worker@example.com' }),
          },
        },
        {
          provide: IForgotPasswordUseCase,
          useValue: {
            execute: jest
              .fn()
              .mockResolvedValue({ message: 'Reset email sent' }),
          },
        },
        {
          provide: IVerifyPasswordResetOtpUseCase,
          useValue: {
            execute: jest.fn().mockResolvedValue({ resetToken: 'reset-tok' }),
          },
        },
        {
          provide: IResetPasswordUseCase,
          useValue: {
            execute: jest.fn().mockResolvedValue({ message: 'Password reset' }),
          },
        },
        {
          provide: IChangePasswordUseCase,
          useValue: {
            execute: jest
              .fn()
              .mockResolvedValue({ message: 'Password changed' }),
          },
        },
        // Worker Profile
        {
          provide: IGetWorkerProfileUseCase,
          useValue: { execute: jest.fn().mockResolvedValue({ id: 'wp-1' }) },
        },
        {
          provide: IUpdateWorkerProfileUseCase,
          useValue: { execute: jest.fn() },
        },
        {
          provide: IUpdateWorkerPersonalProfileUseCase,
          useValue: { execute: jest.fn() },
        },
        {
          provide: IUploadWorkerAvatarUseCase,
          useValue: { execute: jest.fn() },
        },
        { provide: IGetWorkerAvatarUseCase, useValue: { execute: jest.fn() } },
        {
          provide: IRemoveWorkerAvatarUseCase,
          useValue: { execute: jest.fn() },
        },
        // Admin
        {
          provide: IListAdminUserUseCase,
          useValue: { execute: jest.fn().mockResolvedValue([]) },
        },
        {
          provide: IGetAdminUserUseCase,
          useValue: { execute: jest.fn().mockResolvedValue({}) },
        },
        { provide: IUpdateAdminUserUseCase, useValue: { execute: jest.fn() } },
        {
          provide: IChangeAdminUserRoleUseCase,
          useValue: { execute: jest.fn() },
        },
        {
          provide: ISetAdminUserBlockStatusUseCase,
          useValue: { execute: jest.fn() },
        },
        {
          provide: IDeactivateAdminUserUseCase,
          useValue: { execute: jest.fn() },
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalInterceptors(new ResponseInterceptor(app.get(Reflector)));
    app.useGlobalFilters(new HttpExceptionFilter());

    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('1. Default-Deny On Unadorned Endpoints', () => {
    it('returns 401 Unauthorized for unadorned endpoint when no token cookie is provided', async () => {
      const res = await request(app.getHttpServer()).get(
        '/test-suite/unadorned',
      );

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Authentication token is missing');
    });

    it('returns 401 Unauthorized for unadorned endpoint when an invalid token is provided', async () => {
      const res = await request(app.getHttpServer())
        .get('/test-suite/unadorned')
        .set('Cookie', [`${ACCESS_TOKEN_COOKIE_NAME}=invalid.garbage.token`]);

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Invalid or expired token');
    });

    it('returns 403 Forbidden for unadorned endpoint when a valid token is provided due to fail-closed role authorization', async () => {
      const res = await request(app.getHttpServer())
        .get('/test-suite/unadorned')
        .set('Cookie', [`${ACCESS_TOKEN_COOKIE_NAME}=${workerToken}`]);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain(
        'Access denied: route has no role permissions configured',
      );
    });
  });

  describe('2. Explicit Public Route Opt-Out (@Public)', () => {
    it('returns 200 OK for explicitly public endpoint without any token cookie', async () => {
      const res = await request(app.getHttpServer()).get(
        '/test-suite/explicitly-public',
      );

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.message).toBe('public-success');
    });

    it('returns 200 OK for explicitly public endpoint even with an invalid token cookie', async () => {
      const res = await request(app.getHttpServer())
        .get('/test-suite/explicitly-public')
        .set('Cookie', [`${ACCESS_TOKEN_COOKIE_NAME}=corrupt.token.value`]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.message).toBe('public-success');
    });
  });

  describe('3. All 10 Intentionally Public Endpoints Remain Accessible', () => {
    it('1) GET /health is accessible without token', async () => {
      const res = await request(app.getHttpServer()).get('/health');
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('ok');
    });

    it('2) POST /auth/register/send-otp is accessible without token', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/register/send-otp')
        .send({
          email: 'newuser@example.com',
          password: 'Password123!',
          firstName: 'John',
          lastName: 'Doe',
          role: Role.WORKER,
        });
      expect(res.status).not.toBe(401);
    });

    it('3) POST /auth/register/verify-otp is accessible without token', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/register/verify-otp')
        .send({ email: 'newuser@example.com', otp: '123456' });
      expect(res.status).not.toBe(401);
    });

    it('4) POST /auth/login is accessible without token', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'user@example.com', password: 'Password123!' });
      expect(res.status).not.toBe(401);
    });

    it('5) POST /auth/refresh is accessible without access token', async () => {
      const res = await request(app.getHttpServer()).post('/auth/refresh');
      // Fails with 401 'Refresh token is required', NOT 'Authentication token is missing' (access token)
      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Refresh token is required');
    });

    it('6) POST /auth/forgot-password is accessible without token', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/forgot-password')
        .send({ email: 'forgot@example.com' });
      expect(res.status).not.toBe(401);
    });

    it('7) POST /auth/verify-reset-otp is accessible without token', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/verify-reset-otp')
        .send({ email: 'forgot@example.com', otp: '123456' });
      expect(res.status).not.toBe(401);
    });

    it('8) POST /auth/reset-password is accessible without token', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({
          resetToken: 'reset-token-sample',
          newPassword: 'Password123!',
          confirmPassword: 'Password123!',
        });
      expect(res.status).not.toBe(401);
    });

    it('9) GET /skills catalog is accessible without token', async () => {
      const res = await request(app.getHttpServer()).get('/skills');
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([{ id: 's1', name: 'Plumbing' }]);
    });

    it('10) GET /job-categories is accessible without token', async () => {
      const res = await request(app.getHttpServer()).get('/job-categories');
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([{ id: 'c1', name: 'Logistics' }]);
    });
  });

  describe('4. Representative Protected Endpoints Require Authentication', () => {
    it('GET /auth/me returns 401 without authentication', async () => {
      const res = await request(app.getHttpServer()).get('/auth/me');
      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Authentication token is missing');
    });

    it('POST /auth/logout returns 401 without authentication', async () => {
      const res = await request(app.getHttpServer()).post('/auth/logout');
      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Authentication token is missing');
    });

    it('POST /auth/change-password returns 401 without authentication', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/change-password')
        .send({ currentPassword: 'old', newPassword: 'new' });
      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Authentication token is missing');
    });

    it('GET /worker/profile returns 401 without authentication', async () => {
      const res = await request(app.getHttpServer()).get('/worker/profile');
      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Authentication token is missing');
    });

    it('GET /admin/users returns 401 without authentication', async () => {
      const res = await request(app.getHttpServer()).get('/admin/users');
      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Authentication token is missing');
    });

    it('GET /recruiter/jobs returns 401 without authentication', async () => {
      const res = await request(app.getHttpServer()).get('/recruiter/jobs');
      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Authentication token is missing');
    });
  });

  describe('5. Role Authorization and Access Control', () => {
    it('WORKER accesses worker-only route successfully with valid token', async () => {
      const res = await request(app.getHttpServer())
        .get('/test-suite/worker-only')
        .set('Cookie', [`${ACCESS_TOKEN_COOKIE_NAME}=${workerToken}`]);

      expect(res.status).toBe(200);
      expect(res.body.data.message).toBe('worker-only-success');
    });

    it('WORKER accessing admin-only route receives 403 Forbidden', async () => {
      const res = await request(app.getHttpServer())
        .get('/test-suite/admin-only')
        .set('Cookie', [`${ACCESS_TOKEN_COOKIE_NAME}=${workerToken}`]);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Forbidden resource');
    });

    it('ADMIN accesses admin-only route successfully with valid token', async () => {
      const res = await request(app.getHttpServer())
        .get('/test-suite/admin-only')
        .set('Cookie', [`${ACCESS_TOKEN_COOKIE_NAME}=${adminToken}`]);

      expect(res.status).toBe(200);
      expect(res.body.data.message).toBe('admin-only-success');
    });
  });

  describe('6. Safe Idempotency (Single Token Verification & Single DB Lookup)', () => {
    it('calling endpoint with both global and local guard executes findById exactly once', async () => {
      const res = await request(app.getHttpServer())
        .get('/worker/profile')
        .set('Cookie', [`${ACCESS_TOKEN_COOKIE_NAME}=${workerToken}`]);

      expect(res.status).toBe(200);
      expect(userRepository.findById).toHaveBeenCalledTimes(1);
    });
  });
});
