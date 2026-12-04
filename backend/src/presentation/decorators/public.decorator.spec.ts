import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY, Public } from './public.decorator';

describe('Public Decorator', () => {
  const reflector = new Reflector();

  it('should define IS_PUBLIC_KEY metadata as true on a method', () => {
    class TestController {
      @Public()
      publicMethod() {
        return 'public';
      }

      protectedMethod() {
        return 'protected';
      }
    }

    const instance = new TestController();
    const isMethodPublic = reflector.get<boolean>(
      IS_PUBLIC_KEY,
      instance.publicMethod,
    );
    const isProtectedMethodPublic = reflector.get<boolean>(
      IS_PUBLIC_KEY,
      instance.protectedMethod,
    );

    expect(isMethodPublic).toBe(true);
    expect(isProtectedMethodPublic).toBeUndefined();
  });

  it('should define IS_PUBLIC_KEY metadata as true on a controller class', () => {
    @Public()
    class TestPublicController {
      methodOne() {
        return 'one';
      }
    }

    class TestDefaultController {
      methodTwo() {
        return 'two';
      }
    }

    const isClassPublic = reflector.get<boolean>(
      IS_PUBLIC_KEY,
      TestPublicController,
    );
    const isDefaultClassPublic = reflector.get<boolean>(
      IS_PUBLIC_KEY,
      TestDefaultController,
    );

    expect(isClassPublic).toBe(true);
    expect(isDefaultClassPublic).toBeUndefined();
  });

  it('should be resolvable via getAllAndOverride for both handler and controller', () => {
    @Public()
    class PublicClassController {
      methodA() {
        return 'a';
      }
    }

    class DefaultClassController {
      @Public()
      methodB() {
        return 'b';
      }

      methodC() {
        return 'c';
      }
    }

    const publicClassInstance = new PublicClassController();
    const defaultClassInstance = new DefaultClassController();

    const resultA = reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      publicClassInstance.methodA,
      PublicClassController,
    ]);
    const resultB = reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      defaultClassInstance.methodB,
      DefaultClassController,
    ]);
    const resultC = reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      defaultClassInstance.methodC,
      DefaultClassController,
    ]);

    expect(resultA).toBe(true);
    expect(resultB).toBe(true);
    expect(resultC).toBeUndefined();
  });
});
