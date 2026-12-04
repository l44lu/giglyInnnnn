import * as path from 'path';
import * as fs from 'fs';
import {
  assertE2EDatabaseSafety,
  extractDatabaseName,
  getBackendRootDir,
  getE2EEnvPath,
  loadE2EEnvironment,
  TARGET_TEST_DATABASE_NAME,
} from './e2e-safety-guard';

describe('E2E Database Safety Guard & Environment Loader', () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;
  const originalNodeEnv = process.env.NODE_ENV;
  const tempTestEnvPath = path.resolve(__dirname, 'temp.test.env');

  afterEach(() => {
    if (originalDatabaseUrl !== undefined) {
      process.env.DATABASE_URL = originalDatabaseUrl;
    } else {
      delete process.env.DATABASE_URL;
    }

    if (originalNodeEnv !== undefined) {
      process.env.NODE_ENV = originalNodeEnv;
    } else {
      delete process.env.NODE_ENV;
    }

    if (fs.existsSync(tempTestEnvPath)) {
      fs.unlinkSync(tempTestEnvPath);
    }
  });

  describe('Path Resolution', () => {
    it('resolves backend root directory independently of process.cwd', () => {
      const backendRoot = getBackendRootDir();
      expect(backendRoot).toBeDefined();
      expect(path.isAbsolute(backendRoot)).toBe(true);
      expect(backendRoot.endsWith('backend')).toBe(true);
    });

    it('resolves .env.test relative to backend root directory', () => {
      const envPath = getE2EEnvPath();
      expect(envPath).toBe(path.resolve(getBackendRootDir(), '.env.test'));
    });
  });

  describe('extractDatabaseName', () => {
    it('returns empty string when url is empty or undefined', () => {
      expect(extractDatabaseName(undefined)).toBe('');
      expect(extractDatabaseName('')).toBe('');
    });

    it('correctly extracts database name from standard postgresql URL', () => {
      const url =
        'postgresql://postgres:secretpassword@localhost:5433/gigly_test';
      expect(extractDatabaseName(url)).toBe('gigly_test');
    });

    it('correctly extracts database name when query parameters are present', () => {
      const url =
        'postgresql://postgres:secretpassword@127.0.0.1:5433/gigly_test?schema=public&sslmode=disable';
      expect(extractDatabaseName(url)).toBe('gigly_test');
    });

    it('correctly extracts dev database name "gigly"', () => {
      const url = 'postgresql://postgres:secretpassword@localhost:5433/gigly';
      expect(extractDatabaseName(url)).toBe('gigly');
    });

    it('throws sanitized error without credentials on malformed URL', () => {
      const sensitiveUrl = 'not-a-valid-url-with-secret-password-xyz';
      expect(() => extractDatabaseName(sensitiveUrl)).toThrow(
        '[E2E Safety Guard] Refusing to execute E2E tests: DATABASE_URL is not a valid URL. (Credentials withheld for security)',
      );
      expect(() => extractDatabaseName(sensitiveUrl)).not.toThrow(
        expect.stringContaining('secret-password-xyz'),
      );
    });
  });

  describe('assertE2EDatabaseSafety', () => {
    it('throws when DATABASE_URL is missing / undefined', () => {
      delete process.env.DATABASE_URL;
      expect(() => assertE2EDatabaseSafety()).toThrow(
        /DATABASE_URL is not set/,
      );
    });

    it('throws when target database is the development database "gigly"', () => {
      const devUrl = 'postgresql://postgres:supersecret@localhost:5433/gigly';
      expect(() => assertE2EDatabaseSafety(devUrl)).toThrow(
        /Expected target database "gigly_test", but received "gigly"/,
      );
    });

    it('never leaks username or password in thrown error message for non-test DB', () => {
      const secret = 'super-secret-password-1234';
      const devUrl = `postgresql://admin_user:${secret}@localhost:5433/gigly`;
      let thrownMessage = '';
      try {
        assertE2EDatabaseSafety(devUrl);
      } catch (err: unknown) {
        thrownMessage = (err as Error).message;
      }
      expect(thrownMessage).toContain('Expected target database "gigly_test"');
      expect(thrownMessage).not.toContain(secret);
      expect(thrownMessage).not.toContain('admin_user');
    });

    it('throws when target database is production or another name', () => {
      expect(() =>
        assertE2EDatabaseSafety(
          'postgresql://postgres:pw@db.gigly.com:5432/gigly_production',
        ),
      ).toThrow(
        /Expected target database "gigly_test", but received "gigly_production"/,
      );

      expect(() =>
        assertE2EDatabaseSafety(
          'postgresql://postgres:pw@localhost:5433/postgres',
        ),
      ).toThrow(
        /Expected target database "gigly_test", but received "postgres"/,
      );
    });

    it('succeeds without error when database name is strictly "gigly_test"', () => {
      const validTestUrl =
        'postgresql://postgres:password@localhost:5433/gigly_test';
      expect(() => assertE2EDatabaseSafety(validTestUrl)).not.toThrow();
    });

    it('succeeds without error when database name is "gigly_test" with query parameters', () => {
      const validTestUrlWithParams =
        'postgresql://postgres:password@localhost:5433/gigly_test?schema=public&connection_limit=5';
      expect(() =>
        assertE2EDatabaseSafety(validTestUrlWithParams),
      ).not.toThrow();
    });
  });

  describe('loadE2EEnvironment', () => {
    it('fails closed when .env.test file is missing at expected path', () => {
      const missingPath = path.resolve(__dirname, 'non-existent-test.env');
      expect(() => loadE2EEnvironment(missingPath)).toThrow(
        /dedicated test environment file \(\.env\.test\) is missing/,
      );
    });

    it('fails closed when .env.test targets the development database "gigly"', () => {
      fs.writeFileSync(
        tempTestEnvPath,
        'DATABASE_URL="postgresql://postgres:secretpassword@localhost:5433/gigly"\n',
      );

      expect(() => loadE2EEnvironment(tempTestEnvPath)).toThrow(
        /Expected target database "gigly_test", but received "gigly"/,
      );
    });

    it('fails closed when .env.test lacks DATABASE_URL', () => {
      fs.writeFileSync(tempTestEnvPath, 'SOME_OTHER_VAR="test"\n');

      expect(() => loadE2EEnvironment(tempTestEnvPath)).toThrow(
        /DATABASE_URL is not set in/,
      );
    });

    it('successfully loads when .env.test targets "gigly_test"', () => {
      fs.writeFileSync(
        tempTestEnvPath,
        'DATABASE_URL="postgresql://postgres:pw@localhost:5433/gigly_test"\nJWT_SECRET="test-secret"\n',
      );

      const config = loadE2EEnvironment(tempTestEnvPath);
      expect(config.databaseName).toBe('gigly_test');
      expect(process.env.NODE_ENV).toBe('test');
      expect(process.env.JWT_SECRET).toBe('test-secret');
    });

    it('overrides any pre-existing ambient development DATABASE_URL with .env.test', () => {
      process.env.DATABASE_URL =
        'postgresql://postgres:secret@localhost:5433/gigly';
      fs.writeFileSync(
        tempTestEnvPath,
        'DATABASE_URL="postgresql://postgres:pw@localhost:5433/gigly_test"\n',
      );

      const config = loadE2EEnvironment(tempTestEnvPath);
      expect(config.databaseName).toBe('gigly_test');
      expect(process.env.DATABASE_URL).toBe(
        'postgresql://postgres:pw@localhost:5433/gigly_test',
      );
    });
  });

  describe('TARGET_TEST_DATABASE_NAME constant', () => {
    it('is strictly "gigly_test"', () => {
      expect(TARGET_TEST_DATABASE_NAME).toBe('gigly_test');
    });
  });
});
