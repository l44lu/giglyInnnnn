import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '../../domain/enums/role.enum';
import { RolesGuard } from './roles.guard';
import { ROLES_KEY, Roles } from '../decorators/roles.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let reflector: jest.Mocked<Reflector>;

  const mockExecutionContext = (user?: {
    id: string;
    email: string;
    role: Role;
  }) => {
    const request: { user?: { id: string; email: string; role: Role } } = {
      user,
    };

    return {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
      getHandler: () => jest.fn(),
      getClass: () => jest.fn(),
    } as unknown as ExecutionContext;
  };

  const setRouteMetadata = (options: {
    isPublic?: boolean;
    roles?: Role[];
  }) => {
    reflector.getAllAndOverride.mockImplementation((key: string) => {
      if (key === IS_PUBLIC_KEY) {
        return options.isPublic ?? false;
      }
      if (key === ROLES_KEY) {
        return options.roles;
      }
      return undefined;
    });
  };

  beforeEach(() => {
    reflector = {
      getAllAndOverride: jest.fn(),
    } as unknown as jest.Mocked<Reflector>;

    setRouteMetadata({ roles: undefined, isPublic: false });
    guard = new RolesGuard(reflector);
  });

  it('should be defined', () => {
    expect(guard).toBeDefined();
  });

  it('should ALLOW access to a public endpoint without an authenticated user', () => {
    setRouteMetadata({ isPublic: true });
    const context = mockExecutionContext(undefined);

    const result = guard.canActivate(context);
    expect(result).toBe(true);
  });

  it('should DENY access with 403 Forbidden if a protected endpoint has no @Roles() metadata', () => {
    setRouteMetadata({ isPublic: false, roles: undefined });
    const context = mockExecutionContext({
      id: '1',
      email: 'user@example.com',
      role: Role.WORKER,
    });

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    expect(() => guard.canActivate(context)).toThrow(
      'Access denied: route has no role permissions configured',
    );
  });

  it('should DENY access with 403 Forbidden if a protected endpoint has an empty @Roles() array', () => {
    setRouteMetadata({ isPublic: false, roles: [] });
    const context = mockExecutionContext({
      id: '1',
      email: 'user@example.com',
      role: Role.WORKER,
    });

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    expect(() => guard.canActivate(context)).toThrow(
      'Access denied: route has no role permissions configured',
    );
  });

  it('should ALLOW access when an ADMIN accesses an ADMIN-protected endpoint', () => {
    setRouteMetadata({ roles: [Role.ADMIN] });
    const context = mockExecutionContext({
      id: 'admin-1',
      email: 'admin@gigly.com',
      role: Role.ADMIN,
    });

    const result = guard.canActivate(context);
    expect(result).toBe(true);
  });

  it('should DENY access with 403 Forbidden when a WORKER accesses an ADMIN-protected endpoint', () => {
    setRouteMetadata({ roles: [Role.ADMIN] });
    const context = mockExecutionContext({
      id: 'worker-1',
      email: 'alex@gigly.com',
      role: Role.WORKER,
    });

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('should DENY access with 403 Forbidden when a RECRUITER accesses an ADMIN-protected endpoint', () => {
    setRouteMetadata({ roles: [Role.ADMIN] });
    const context = mockExecutionContext({
      id: 'recruiter-1',
      email: 'sarah@gigly.com',
      role: Role.RECRUITER,
    });

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('should throw 401 Unauthorized if user is not authenticated on a role-protected route', () => {
    setRouteMetadata({ roles: [Role.ADMIN] });
    const context = mockExecutionContext(undefined);

    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
  });

  it('should ALLOW access if user has one of multiple allowed roles', () => {
    setRouteMetadata({ roles: [Role.WORKER, Role.RECRUITER] });

    const workerContext = mockExecutionContext({
      id: 'worker-1',
      email: 'alex@gigly.com',
      role: Role.WORKER,
    });
    expect(guard.canActivate(workerContext)).toBe(true);

    const recruiterContext = mockExecutionContext({
      id: 'recruiter-1',
      email: 'sarah@gigly.com',
      role: Role.RECRUITER,
    });
    expect(guard.canActivate(recruiterContext)).toBe(true);
  });

  it('should ALLOW WORKER and DENY ADMIN/RECRUITER when route requires WORKER', () => {
    setRouteMetadata({ roles: [Role.WORKER] });

    const workerCtx = mockExecutionContext({
      id: 'worker-1',
      email: 'alex@gigly.com',
      role: Role.WORKER,
    });
    expect(guard.canActivate(workerCtx)).toBe(true);

    const adminCtx = mockExecutionContext({
      id: 'admin-1',
      email: 'admin@gigly.com',
      role: Role.ADMIN,
    });
    expect(() => guard.canActivate(adminCtx)).toThrow(ForbiddenException);

    const recruiterCtx = mockExecutionContext({
      id: 'recruiter-1',
      email: 'sarah@gigly.com',
      role: Role.RECRUITER,
    });
    expect(() => guard.canActivate(recruiterCtx)).toThrow(ForbiddenException);
  });

  it('should ALLOW RECRUITER and DENY ADMIN/WORKER when route requires RECRUITER', () => {
    setRouteMetadata({ roles: [Role.RECRUITER] });

    const recruiterCtx = mockExecutionContext({
      id: 'recruiter-1',
      email: 'sarah@gigly.com',
      role: Role.RECRUITER,
    });
    expect(guard.canActivate(recruiterCtx)).toBe(true);

    const adminCtx = mockExecutionContext({
      id: 'admin-1',
      email: 'admin@gigly.com',
      role: Role.ADMIN,
    });
    expect(() => guard.canActivate(adminCtx)).toThrow(ForbiddenException);

    const workerCtx = mockExecutionContext({
      id: 'worker-1',
      email: 'alex@gigly.com',
      role: Role.WORKER,
    });
    expect(() => guard.canActivate(workerCtx)).toThrow(ForbiddenException);
  });

  it('should ALLOW all three roles (ADMIN, WORKER, RECRUITER) on shared endpoints like /auth/me', () => {
    setRouteMetadata({
      roles: [Role.ADMIN, Role.WORKER, Role.RECRUITER],
    });

    const adminCtx = mockExecutionContext({
      id: 'admin-1',
      email: 'admin@gigly.com',
      role: Role.ADMIN,
    });
    expect(guard.canActivate(adminCtx)).toBe(true);

    const workerCtx = mockExecutionContext({
      id: 'worker-1',
      email: 'alex@gigly.com',
      role: Role.WORKER,
    });
    expect(guard.canActivate(workerCtx)).toBe(true);

    const recruiterCtx = mockExecutionContext({
      id: 'recruiter-1',
      email: 'sarah@gigly.com',
      role: Role.RECRUITER,
    });
    expect(guard.canActivate(recruiterCtx)).toBe(true);

    const unknownRoleCtx = mockExecutionContext({
      id: 'other-1',
      email: 'other@gigly.com',
      role: 'GUEST' as unknown as Role,
    });
    expect(() => guard.canActivate(unknownRoleCtx)).toThrow(ForbiddenException);
  });

  describe('Metadata inheritance and override behavior', () => {
    @Roles(Role.WORKER)
    class TestController {
      @Roles(Role.ADMIN)
      adminOnlyMethod() {}

      inheritedWorkerMethod() {}
    }

    let realReflector: Reflector;
    let guardWithRealReflector: RolesGuard;
    let testInstance: TestController;

    beforeEach(() => {
      realReflector = new Reflector();
      guardWithRealReflector = new RolesGuard(realReflector);
      testInstance = new TestController();
    });

    const createRealContext = (
      handler: (...args: unknown[]) => unknown,
      user?: { id: string; email: string; role: Role },
    ): ExecutionContext =>
      ({
        getHandler: () => handler,
        getClass: () => TestController,
        switchToHttp: () => ({
          getRequest: () => ({ user }),
        }),
      }) as unknown as ExecutionContext;

    it('method-level @Roles(Role.ADMIN) correctly overrides class-level @Roles(Role.WORKER)', () => {
      const adminCtx = createRealContext(testInstance.adminOnlyMethod, {
        id: 'admin-1',
        email: 'admin@gigly.com',
        role: Role.ADMIN,
      });
      expect(guardWithRealReflector.canActivate(adminCtx)).toBe(true);

      const workerCtx = createRealContext(testInstance.adminOnlyMethod, {
        id: 'worker-1',
        email: 'worker@gigly.com',
        role: Role.WORKER,
      });
      expect(() => guardWithRealReflector.canActivate(workerCtx)).toThrow(
        ForbiddenException,
      );
    });

    it('method without @Roles() decorator correctly inherits class-level @Roles(Role.WORKER)', () => {
      const workerCtx = createRealContext(testInstance.inheritedWorkerMethod, {
        id: 'worker-1',
        email: 'worker@gigly.com',
        role: Role.WORKER,
      });
      expect(guardWithRealReflector.canActivate(workerCtx)).toBe(true);

      const adminCtx = createRealContext(testInstance.inheritedWorkerMethod, {
        id: 'admin-1',
        email: 'admin@gigly.com',
        role: Role.ADMIN,
      });
      expect(() => guardWithRealReflector.canActivate(adminCtx)).toThrow(
        ForbiddenException,
      );
    });
  });
});
