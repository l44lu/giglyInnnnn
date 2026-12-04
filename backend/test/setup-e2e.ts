import { loadE2EEnvironment } from './helpers/e2e-safety-guard';

/**
 * Jest E2E Global Setup File
 *
 * Runs before any E2E test files are loaded or executed.
 * Guarantees that:
 * 1. Dedicated backend/.env.test is explicitly loaded and verified.
 * 2. NODE_ENV is set to 'test'.
 * 3. Preflight database safety guard is strictly enforced: execution immediately aborts
 *    if .env.test is missing or targets any database other than 'gigly_test'.
 */
loadE2EEnvironment();
