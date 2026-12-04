import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { loadE2EEnvironment } from '../helpers/e2e-safety-guard';

// 1. Explicitly load .env.test and enforce preflight database safety check
loadE2EEnvironment();

export const SYSTEM_ROLES = [
  {
    code: 'ADMIN',
    name: 'Administrator',
    description:
      'Platform administrator with full administrative and moderation access.',
    isSystem: true,
    isActive: true,
    isAssignableOnRegistration: false,
  },
  {
    code: 'WORKER',
    name: 'Worker',
    description:
      'Freelancer / worker capable of discovering, applying for, and completing jobs.',
    isSystem: true,
    isActive: true,
    isAssignableOnRegistration: true,
  },
  {
    code: 'RECRUITER',
    name: 'Recruiter',
    description:
      'Employer / client capable of posting jobs, reviewing candidates, and hiring.',
    isSystem: true,
    isActive: true,
    isAssignableOnRegistration: true,
  },
];

export const BASELINE_SKILLS = [
  'Inventory Management',
  'Customer Service',
  'Food Serving',
  'Table Service',
  'Kitchen Helper',
  'Dishwashing',
  'Food Preparation',
  'Restaurant Cleaning',
  'General Cleaning',
  'Housekeeping',
  'Packing',
  'Loading & Unloading',
  'Stock Handling',
];

export const E2E_FIXTURE_USERS = [
  {
    key: 'ADMIN',
    email: 'e2e-admin@gigly.test',
    password: 'Password123!',
    roleCode: 'ADMIN',
    firstName: 'Admin',
    lastName: 'E2E',
    phone: '+1000000000',
    location: 'Headquarters',
    bio: 'Platform Administrator for E2E testing',
  },
  {
    key: 'WORKER',
    email: 'e2e-worker@gigly.test',
    password: 'Password123!',
    roleCode: 'WORKER',
    firstName: 'Worker',
    lastName: 'E2E',
    phone: '+1000000001',
    location: 'Test City',
    bio: 'Primary Worker for E2E testing',
    workerProfile: {
      headline: 'Experienced E2E Freelancer',
      yearsExperience: 3,
      availabilityStatus: 'available',
      isOpenToWork: true,
    },
  },
  {
    key: 'RECRUITER',
    email: 'e2e-recruiter@gigly.test',
    password: 'Password123!',
    roleCode: 'RECRUITER',
    firstName: 'Recruiter',
    lastName: 'E2E',
    phone: '+1000000002',
    location: 'Test City',
    bio: 'Primary Recruiter for E2E testing',
    recruiterProfile: {
      roleTitle: 'Technical Recruiter',
      yearsExperience: 5,
    },
  },
  {
    key: 'RECRUITER_B',
    email: 'e2e-recruiter-b@gigly.test',
    password: 'Password123!',
    roleCode: 'RECRUITER',
    firstName: 'RecruiterB',
    lastName: 'E2E',
    phone: '+1000000003',
    location: 'Test City',
    bio: 'Secondary Recruiter for E2E testing',
    recruiterProfile: {
      roleTitle: 'Senior Hiring Manager',
      yearsExperience: 7,
    },
  },
];

export interface FixtureSummary {
  rolesCount: number;
  skillsCount: number;
  usersCount: number;
}

/**
 * Idempotently seeds deterministic fixtures into the 'gigly_test' database.
 *
 * @param customPrisma - Optional PrismaClient instance
 * @param customEnvPath - Optional path to test environment file
 * @returns Summary of seeded records
 */
export async function seedE2EFixtures(
  customPrisma?: PrismaClient,
  customEnvPath?: string,
): Promise<FixtureSummary> {
  const { databaseUrl } = loadE2EEnvironment(customEnvPath);

  const prisma =
    customPrisma ||
    new PrismaClient({
      datasources: {
        db: { url: databaseUrl },
      },
    });
  const shouldDisconnect = !customPrisma;

  try {
    // 1. Seed System Roles
    const roleIdMap = new Map<string, string>();
    for (const roleDef of SYSTEM_ROLES) {
      const role = await prisma.appRole.upsert({
        where: { code: roleDef.code },
        update: {
          name: roleDef.name,
          description: roleDef.description,
          isSystem: roleDef.isSystem,
          isActive: roleDef.isActive,
          isAssignableOnRegistration: roleDef.isAssignableOnRegistration,
        },
        create: {
          code: roleDef.code,
          name: roleDef.name,
          description: roleDef.description,
          isSystem: roleDef.isSystem,
          isActive: roleDef.isActive,
          isAssignableOnRegistration: roleDef.isAssignableOnRegistration,
        },
      });
      roleIdMap.set(role.code, role.id);
    }

    // 2. Seed Baseline Practical Skills
    for (const name of BASELINE_SKILLS) {
      await prisma.skill.upsert({
        where: { name },
        update: {},
        create: { name },
      });
    }

    // 3. Hash common password
    const passwordHash = await bcrypt.hash('Password123!', 10);

    // 4. Seed Deterministic Users and Profiles
    for (const u of E2E_FIXTURE_USERS) {
      const roleId = roleIdMap.get(u.roleCode);
      if (!roleId) {
        throw new Error(`Role [${u.roleCode}] was not found in roleIdMap`);
      }

      const user = await prisma.user.upsert({
        where: { email: u.email },
        update: {
          roleId,
          firstName: u.firstName,
          lastName: u.lastName,
          phone: u.phone,
          location: u.location,
          bio: u.bio,
          isVerified: true,
          isBlocked: false,
          isActive: true,
          passwordHash,
        },
        create: {
          email: u.email,
          passwordHash,
          roleId,
          firstName: u.firstName,
          lastName: u.lastName,
          phone: u.phone,
          location: u.location,
          bio: u.bio,
          isVerified: true,
          isBlocked: false,
          isActive: true,
        },
      });

      if (u.workerProfile) {
        await prisma.workerProfile.upsert({
          where: { userId: user.id },
          update: {
            headline: u.workerProfile.headline,
            yearsExperience: u.workerProfile.yearsExperience,
            availabilityStatus: u.workerProfile.availabilityStatus,
            isOpenToWork: u.workerProfile.isOpenToWork,
          },
          create: {
            userId: user.id,
            headline: u.workerProfile.headline,
            yearsExperience: u.workerProfile.yearsExperience,
            availabilityStatus: u.workerProfile.availabilityStatus,
            isOpenToWork: u.workerProfile.isOpenToWork,
          },
        });
      }

      if (u.recruiterProfile) {
        await prisma.recruiterProfile.upsert({
          where: { userId: user.id },
          update: {
            roleTitle: u.recruiterProfile.roleTitle,
            yearsExperience: u.recruiterProfile.yearsExperience,
          },
          create: {
            userId: user.id,
            roleTitle: u.recruiterProfile.roleTitle,
            yearsExperience: u.recruiterProfile.yearsExperience,
          },
        });
      }
    }

    return {
      rolesCount: SYSTEM_ROLES.length,
      skillsCount: BASELINE_SKILLS.length,
      usersCount: E2E_FIXTURE_USERS.length,
    };
  } finally {
    if (shouldDisconnect) {
      await prisma.$disconnect();
    }
  }
}

if (require.main === module) {
  seedE2EFixtures()
    .then((summary) => {
      console.log('Deterministic E2E fixtures seeded successfully:');
      console.log(`  Roles:  ${summary.rolesCount}`);
      console.log(`  Skills: ${summary.skillsCount}`);
      console.log(`  Users:  ${summary.usersCount}`);
      process.exit(0);
    })
    .catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Failed to seed E2E fixtures:', message);
      process.exit(1);
    });
}
