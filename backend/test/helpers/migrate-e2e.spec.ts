import * as path from 'path';
import * as fs from 'fs';
import { runE2EMigrations } from './migrate-e2e';

describe('Safe E2E Migration Runner', () => {
  const tempTestEnvPath = path.resolve(__dirname, 'temp.migrate.env');

  afterEach(() => {
    if (fs.existsSync(tempTestEnvPath)) {
      fs.unlinkSync(tempTestEnvPath);
    }
  });

  it('fails closed and refuses migration execution when test env file is missing', () => {
    const missingEnvPath = path.resolve(__dirname, 'missing-test.env');
    expect(() => runE2EMigrations(missingEnvPath)).toThrow(
      /dedicated test environment file \(\.env\.test\) is missing/,
    );
  });

  it('fails closed and refuses migration execution when test env targets dev database "gigly"', () => {
    fs.writeFileSync(
      tempTestEnvPath,
      'DATABASE_URL="postgresql://postgres:secretpassword@localhost:5433/gigly"\n',
    );

    expect(() => runE2EMigrations(tempTestEnvPath)).toThrow(
      /Expected target database "gigly_test", but received "gigly"/,
    );
  });
});
