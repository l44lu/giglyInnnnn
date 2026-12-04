import { spawnSync } from 'child_process';
import * as path from 'path';
import { loadE2EEnvironment, getBackendRootDir } from './e2e-safety-guard';

/**
 * Safe E2E Migration Runner
 *
 * Enforces strict preflight validation before invoking Prisma migrations.
 * Guarantees that:
 * 1. backend/.env.test is explicitly loaded and verified.
 * 2. Target database is strictly 'gigly_test' before prisma migrate deploy is invoked.
 * 3. Never executes against 'gigly' or any fallback environment.
 * 4. Propagates Prisma's exit code.
 */
export function runE2EMigrations(customEnvPath?: string): number {
  // 1. Explicitly load .env.test and validate target DB is strictly 'gigly_test'
  const { databaseUrl } = loadE2EEnvironment(customEnvPath);

  const backendDir = getBackendRootDir();
  const schemaPath = path.resolve(backendDir, 'prisma/schema.prisma');
  const prismaBin = path.resolve(backendDir, 'node_modules/.bin/prisma');

  // 2. Safely invoke prisma migrate deploy with the validated DATABASE_URL in env
  const result = spawnSync(
    process.execPath,
    [prismaBin, 'migrate', 'deploy', `--schema=${schemaPath}`],
    {
      cwd: backendDir,
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
        NODE_ENV: 'test',
      },
      stdio: 'inherit',
    },
  );

  if (result.error) {
    throw result.error;
  }

  return result.status ?? 1;
}

if (require.main === module) {
  try {
    const exitCode = runE2EMigrations();
    process.exit(exitCode);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(message);
    process.exit(1);
  }
}
