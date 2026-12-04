import * as path from 'path';
import * as fs from 'fs';
import * as dotenv from 'dotenv';

/**
 * E2E Database Safety Guard & Environment Loader
 *
 * Enforces strict fail-closed database isolation for End-to-End test suites.
 * Prevents accidental execution against the development database ('gigly'),
 * staging databases, or production environments.
 *
 * Invariant: E2E suites mutate persistent database state and must ONLY run
 * against a dedicated database whose name is exactly 'gigly_test'.
 */

export const TARGET_TEST_DATABASE_NAME = 'gigly_test';

export interface E2EEnvironmentConfig {
  backendRootDir: string;
  envPath: string;
  databaseUrl: string;
  databaseName: string;
}

/**
 * Resolves the backend root directory path based on this helper's location.
 * Independent of process.cwd().
 */
export function getBackendRootDir(): string {
  // __dirname is <backendRootDir>/test/helpers
  return path.resolve(__dirname, '../../');
}

/**
 * Resolves the absolute path to backend/.env.test.
 * Independent of caller's current working directory.
 */
export function getE2EEnvPath(): string {
  return path.resolve(getBackendRootDir(), '.env.test');
}

/**
 * Extracts the database name from a PostgreSQL connection URL without exposing credentials.
 *
 * @param databaseUrl - PostgreSQL connection string
 * @returns Clean database name (e.g. 'gigly_test')
 * @throws Error if the URL is invalid or malformed
 */
export function extractDatabaseName(databaseUrl?: string): string {
  if (!databaseUrl || typeof databaseUrl !== 'string') {
    return '';
  }

  try {
    const parsed = new URL(databaseUrl);
    // pathname starts with '/' (e.g. '/gigly_test')
    const rawPath = parsed.pathname.replace(/^\//, '');
    const dbName = rawPath.split('/')[0].split('?')[0];
    return dbName;
  } catch {
    throw new Error(
      '[E2E Safety Guard] Refusing to execute E2E tests: DATABASE_URL is not a valid URL. (Credentials withheld for security)',
    );
  }
}

/**
 * Preflight guard asserting that a given database URL targets strictly 'gigly_test'.
 *
 * @param databaseUrl - Connection string to validate
 * @throws Error if databaseUrl is unset, malformed, or targets any database other than 'gigly_test'
 */
export function assertE2EDatabaseSafety(databaseUrl?: string): void {
  const url = databaseUrl || process.env.DATABASE_URL;

  if (!url) {
    throw new Error(
      `[E2E Safety Guard] Refusing to execute E2E tests: DATABASE_URL is not set.\n` +
        `A dedicated "${TARGET_TEST_DATABASE_NAME}" database is strictly required.\n` +
        `Configure DATABASE_URL or create backend/.env.test pointing to "${TARGET_TEST_DATABASE_NAME}".`,
    );
  }

  const dbName = extractDatabaseName(url);

  if (dbName !== TARGET_TEST_DATABASE_NAME) {
    throw new Error(
      `[E2E Safety Guard] Refusing to execute E2E tests!\n` +
        `Expected target database "${TARGET_TEST_DATABASE_NAME}", but received "${dbName || 'unknown'}".\n` +
        `E2E tests mutate database records and must NEVER run against development ("gigly"), staging, or production databases.`,
    );
  }
}

/**
 * Loads backend/.env.test explicitly and validates the database target with fail-closed safety.
 *
 * Rules:
 * 1. Resolves backend/.env.test relative to the backend project root (independent of process.cwd()).
 * 2. If backend/.env.test does NOT exist: THROW immediately. Do NOT silently fall back to .env or ambient dev variables.
 * 3. Loads .env.test using dotenv with override: true (so dev .env values cannot leak through).
 * 4. Ensures NODE_ENV is set to 'test'.
 * 5. Extracts and validates DATABASE_URL: must be present, valid URL, and database name === 'gigly_test'.
 * 6. Never logs or leaks credentials.
 *
 * @param customEnvPath - Optional override for testing purposes
 * @returns Validated environment configuration
 */
export function loadE2EEnvironment(
  customEnvPath?: string,
): E2EEnvironmentConfig {
  const backendRootDir = getBackendRootDir();
  const envPath = customEnvPath || getE2EEnvPath();

  if (!fs.existsSync(envPath)) {
    throw new Error(
      `[E2E Safety Guard] Refusing to execute E2E tasks: dedicated test environment file (.env.test) is missing.\n` +
        `Expected file at: ${envPath}\n` +
        `E2E operations must never run against development or fallback environments.\n` +
        `Please copy .env.test.example to .env.test and ensure DATABASE_URL targets "${TARGET_TEST_DATABASE_NAME}".`,
    );
  }

  // Load .env.test with override: true so values take precedence over any prior environment
  const result = dotenv.config({ path: envPath, override: true });
  if (result.error) {
    throw new Error(
      `[E2E Safety Guard] Failed to parse test environment file (.env.test): ${result.error.message}`,
    );
  }

  process.env.NODE_ENV = 'test';

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl || typeof databaseUrl !== 'string') {
    throw new Error(
      `[E2E Safety Guard] Refusing to execute E2E tasks: DATABASE_URL is not set in ${envPath}.\n` +
        `A dedicated "${TARGET_TEST_DATABASE_NAME}" database is strictly required.`,
    );
  }

  const databaseName = extractDatabaseName(databaseUrl);
  if (databaseName !== TARGET_TEST_DATABASE_NAME) {
    throw new Error(
      `[E2E Safety Guard] Refusing to execute E2E tasks!\n` +
        `Expected target database "${TARGET_TEST_DATABASE_NAME}", but received "${databaseName || 'unknown'}".\n` +
        `E2E operations mutate database records and must NEVER run against development ("gigly"), staging, or production databases.`,
    );
  }

  return {
    backendRootDir,
    envPath,
    databaseUrl,
    databaseName,
  };
}
