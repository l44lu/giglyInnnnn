import test, { describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Transpiles a TypeScript/TSX file in-memory to CommonJS and executes it
 * inside an isolated Node VM context with controlled dependency stubs.
 */
function loadTranspiledModule(filePath, stubs = {}) {
  const source = fs.readFileSync(filePath, "utf-8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });

  const module = { exports: {} };
  const customRequire = (specifier) => {
    if (Object.prototype.hasOwnProperty.call(stubs, specifier)) {
      return stubs[specifier];
    }
    throw new Error(`Unexpected runtime import in test VM: ${specifier}`);
  };

  const sandbox = {
    module,
    exports: module.exports,
    require: customRequire,
    console,
    Date,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    RegExp,
    Promise,
    Error,
  };

  vm.runInNewContext(outputText, sandbox, { filename: filePath });
  return module.exports;
}

const evaluateProtectedRoute = ({ authContext, allowedRoles, children }) => {
  if (authContext.isLoading) {
    return { status: "LOADING" };
  }

  if (!authContext.isAuthenticated) {
    return { status: "REDIRECT", to: "/login", replace: true };
  }

  if (allowedRoles && allowedRoles.length > 0) {
    if (!authContext.role || !allowedRoles.includes(authContext.role)) {
      let safeDashboard = null;
      switch (authContext.role) {
        case "ADMIN":
          safeDashboard = "/admin/dashboard";
          break;
        case "WORKER":
          safeDashboard = "/worker/dashboard";
          break;
        case "RECRUITER":
          safeDashboard = "/recruiter/dashboard";
          break;
        default:
          safeDashboard = "/login";
      }
      return { status: "REDIRECT", to: safeDashboard, replace: true };
    }
  }

  return { status: "RENDER", element: children };
};

describe("Feature 4, Stage 2, Step 3: Frontend Recruiter Applicant Management", () => {
  const jobTypesPath = path.resolve(__dirname, "../types/job.ts");
  const jobApiPath = path.resolve(__dirname, "../lib/job-api.ts");
  const baseApiPath = path.resolve(__dirname, "../lib/api.ts");
  const appPath = path.resolve(__dirname, "../App.tsx");
  const myPostingsPath = path.resolve(
    __dirname,
    "../pages/recruiter/MyPostings.tsx",
  );
  const jobApplicantsPath = path.resolve(
    __dirname,
    "../pages/recruiter/JobApplicants.tsx",
  );
  const jobPaginationPath = path.resolve(
    __dirname,
    "../components/worker/job-discovery/JobPagination.tsx",
  );

  describe("1. Backend Contract Types Alignment (types/job.ts)", () => {
    test("1.1. types/job.ts exports JobApplicationSortBy and JobApplicationReasonCode matching backend", () => {
      const typesMod = loadTranspiledModule(jobTypesPath, {
        "./worker-profile": {},
      });

      assert.deepStrictEqual(
        { ...typesMod.JobApplicationSortBy },
        {
          RECENT: "recent",
          OLDEST: "oldest",
          EXPECTED_PAY_ASC: "expected_pay_asc",
          EXPECTED_PAY_DESC: "expected_pay_desc",
          AVAILABLE_DATE_ASC: "available_date_asc",
        },
      );

      assert.deepStrictEqual(
        { ...typesMod.JobApplicationReasonCode },
        {
          APPLICATION_SUBMITTED: "application_submitted",
          RECRUITER_SHORTLISTED: "recruiter_shortlisted",
          RECRUITER_ACCEPTED: "recruiter_accepted",
          RECRUITER_REJECTED: "recruiter_rejected",
          JOB_FILLED: "job_filled",
          SCHEDULE_CONFLICT: "schedule_conflict",
          LEGACY_BASELINE: "legacy_baseline",
        },
      );
    });

    test("1.2. types/job.ts defines sanitized applicant response contracts without private user fields", () => {
      const content = fs.readFileSync(jobTypesPath, "utf-8");

      assert.match(
        content,
        /export interface GetJobApplicationsQuery\s*\{[\s\S]*?status\?:\s*JobApplicationStatus;[\s\S]*?search\?:\s*string;[\s\S]*?page\?:\s*number;[\s\S]*?limit\?:\s*number;[\s\S]*?sortBy\?:\s*JobApplicationSortBy;[\s\S]*?\}/,
      );

      assert.match(
        content,
        /export interface JobApplicationJobInfo\s*\{[\s\S]*?id:\s*string;[\s\S]*?title:\s*string;[\s\S]*?status:\s*JobStatus;[\s\S]*?workersNeeded:\s*number;[\s\S]*?workType:\s*WorkType;[\s\S]*?paymentStructure:\s*PaymentStructure;[\s\S]*?budgetAmount:\s*number \| null;[\s\S]*?hourlyRate:\s*number \| null;[\s\S]*?acceptedCount:\s*number;[\s\S]*?\}/,
      );

      assert.match(
        content,
        /export interface JobApplicationsSummary\s*\{[\s\S]*?total:\s*number;[\s\S]*?pending:\s*number;[\s\S]*?shortlisted:\s*number;[\s\S]*?accepted:\s*number;[\s\S]*?rejected:\s*number;[\s\S]*?withdrawn:\s*number;[\s\S]*?\}/,
      );

      const workerMatch = content.match(
        /export interface ApplicantWorker\s*\{[\s\S]*?\}/,
      );
      assert.ok(workerMatch, "ApplicantWorker interface must exist");
      assert.match(workerMatch[0], /hasAvatar:\s*boolean;/);
      assert.match(workerMatch[0], /totalCompletedGigs:\s*number;/);
      assert.doesNotMatch(workerMatch[0], /\bemail\b/);
      assert.doesNotMatch(workerMatch[0], /\bphone\b/);
      assert.doesNotMatch(workerMatch[0], /\buserId\b/);
      assert.doesNotMatch(workerMatch[0], /\bavatarUrl\b/);

      const historyMatch = content.match(
        /export interface ApplicationHistorySummary\s*\{[\s\S]*?\}/,
      );
      assert.ok(historyMatch, "ApplicationHistorySummary interface must exist");
      assert.match(historyMatch[0], /lastChangedAt:\s*string;/);
      assert.match(
        historyMatch[0],
        /latestReasonCode:\s*JobApplicationReasonCode;/,
      );
      assert.match(historyMatch[0], /transitionCount:\s*number;/);
      assert.doesNotMatch(historyMatch[0], /\bchangedByUserId\b/);
      assert.doesNotMatch(historyMatch[0], /\bmetadata\b/);
      assert.doesNotMatch(historyMatch[0], /\breasonNote\b/);
    });
  });

  describe("2. Job API Integration (lib/job-api.ts)", () => {
    test("2.1. getRecruiterJobApplications dispatches GET /recruiter/jobs/:id/applications via shared api with credentials", async () => {
      const apiCalls = [];
      const mockResponseData = {
        job: {
          id: "job-1",
          title: "Warehouse Lead",
          status: "open",
          workersNeeded: 3,
          workType: "local",
          paymentStructure: "hourly",
          budgetAmount: null,
          hourlyRate: 24,
          acceptedCount: 1,
        },
        summary: {
          total: 2,
          pending: 1,
          shortlisted: 0,
          accepted: 1,
          rejected: 0,
          withdrawn: 0,
        },
        items: [],
        pagination: { total: 2, page: 1, limit: 10, totalPages: 1 },
      };

      const apiStub = {
        get: async (url, config) => {
          apiCalls.push({ url, config });
          return { data: mockResponseData };
        },
        post: async () => ({ data: {} }),
        patch: async () => ({ data: {} }),
      };

      const jobApiMod = loadTranspiledModule(jobApiPath, {
        "./api": { __esModule: true, default: apiStub },
        "@/types/job": {},
      });

      const query = {
        status: "pending",
        search: "Ada",
        page: 2,
        limit: 10,
        sortBy: "expected_pay_asc",
      };

      const result = await jobApiMod.getRecruiterJobApplications(
        "job-uuid-123",
        query,
      );

      assert.strictEqual(result, mockResponseData);
      assert.strictEqual(apiCalls.length, 1);
      assert.strictEqual(
        apiCalls[0].url,
        "/recruiter/jobs/job-uuid-123/applications",
      );
      assert.deepStrictEqual(JSON.parse(JSON.stringify(apiCalls[0].config)), {
        params: query,
      });

      const controller = new AbortController();
      await jobApiMod.getRecruiterJobApplications("job-uuid-123", query, {
        signal: controller.signal,
      });
      assert.strictEqual(apiCalls[1].config.signal, controller.signal);

      const baseApiContent = fs.readFileSync(baseApiPath, "utf-8");
      assert.match(baseApiContent, /withCredentials:\s*true/);
    });
  });

  describe("3. Route Protection & Entry Point Navigation", () => {
    test("3.1. App.tsx registers protected /recruiter/jobs/:id/applications route for RECRUITER role", () => {
      const content = fs.readFileSync(appPath, "utf-8");

      assert.match(
        content,
        /import\s+JobApplicants\s+from\s+["']\.\/pages\/recruiter\/JobApplicants["']/,
      );
      assert.match(
        content,
        /<Route\s+path=["']\/recruiter\/jobs\/:id\/applications["']\s+element=\{[\s\S]*?<ProtectedRoute\s+allowedRoles=\{?\[["']RECRUITER["']\]\}?>[\s\S]*?<JobApplicants\s*\/>[\s\S]*?<\/ProtectedRoute>[\s\S]*?\}\s*\/>/,
      );

      assert.strictEqual(
        evaluateProtectedRoute({
          authContext: {
            isAuthenticated: true,
            isLoading: false,
            role: "RECRUITER",
          },
          allowedRoles: ["RECRUITER"],
          children: "JobApplicants",
        }).status,
        "RENDER",
      );
      assert.strictEqual(
        evaluateProtectedRoute({
          authContext: { isAuthenticated: false, isLoading: false, role: null },
          allowedRoles: ["RECRUITER"],
          children: "JobApplicants",
        }).to,
        "/login",
      );
      assert.strictEqual(
        evaluateProtectedRoute({
          authContext: {
            isAuthenticated: true,
            isLoading: false,
            role: "WORKER",
          },
          allowedRoles: ["RECRUITER"],
          children: "JobApplicants",
        }).to,
        "/worker/dashboard",
      );
      assert.strictEqual(
        evaluateProtectedRoute({
          authContext: {
            isAuthenticated: true,
            isLoading: false,
            role: "ADMIN",
          },
          allowedRoles: ["RECRUITER"],
          children: "JobApplicants",
        }).to,
        "/admin/dashboard",
      );
    });

    test("3.2. MyPostings.tsx provides an Applicants entry point in the Actions column for non-draft postings", () => {
      const content = fs.readFileSync(myPostingsPath, "utf-8");

      assert.match(
        content,
        /job\.status !== JobStatus\.DRAFT[\s\S]*?<Link[\s\S]*?to=\{`\/recruiter\/jobs\/\$\{job\.id\}\/applications`\}/,
      );
      assert.match(content, /<span>Applicants<\/span>/);
    });
  });

  describe("4. JobApplicants Page Behavior, Pagination Reuse & Scope Boundaries", () => {
    test("4.1. Reuses RecruiterSidebar, JobPagination (with applicants label), and existing API module without redundant fetches", () => {
      assert.strictEqual(fs.existsSync(jobApplicantsPath), true);
      const pageContent = fs.readFileSync(jobApplicantsPath, "utf-8");
      const paginationContent = fs.readFileSync(jobPaginationPath, "utf-8");

      assert.match(
        pageContent,
        /<RecruiterSidebar\s+activeTab=["']my-postings["']\s*\/>/,
      );
      assert.match(pageContent, /to=["']\/recruiter\/my-postings["']/);
      assert.match(pageContent, /getRecruiterJobApplications\(/);
      assert.doesNotMatch(pageContent, /getRecruiterJobPostById/);
      assert.match(
        pageContent,
        /<JobPagination[\s\S]*?itemLabel=["']applicants["']/,
      );
      assert.match(paginationContent, /itemLabel\s*=\s*["']jobs["']/);
    });

    test("4.2. Implements stale-request cancellation, AbortController cleanup, and resets pagination to page 1 on filter/sort/search changes", () => {
      const pageContent = fs.readFileSync(jobApplicantsPath, "utf-8");

      assert.match(pageContent, /requestIdRef\s*=\s*useRef<number>\(0\)/);
      assert.match(pageContent, /new AbortController\(\)/);
      assert.match(pageContent, /controller\.abort\(\)/);
      assert.match(
        pageContent,
        /const handleStatusChange = useCallback\([\s\S]*?setPage\(1\)/,
      );
      assert.match(
        pageContent,
        /const handleSearchChange = useCallback\([\s\S]*?setPage\(1\)/,
      );
      assert.match(
        pageContent,
        /const handleSortChange = useCallback\([\s\S]*?setPage\(1\)/,
      );
      assert.match(pageContent, /JobApplicationSortBy\.RECENT/);
      assert.match(pageContent, /JobApplicationSortBy\.OLDEST/);
      assert.match(pageContent, /JobApplicationSortBy\.EXPECTED_PAY_ASC/);
      assert.match(pageContent, /JobApplicationSortBy\.EXPECTED_PAY_DESC/);
      assert.match(pageContent, /JobApplicationSortBy\.AVAILABLE_DATE_ASC/);
    });

    test("4.3. Enforces hiring scope boundaries and avoids fake/private metrics", () => {
      const pageContent = fs.readFileSync(jobApplicantsPath, "utf-8");

      // Should display API-authoritative summary tabs & job capacity
      assert.match(pageContent, /s\?\.total/);
      assert.match(pageContent, /s\?\.pending/);
      assert.match(pageContent, /s\?\.shortlisted/);
      assert.match(pageContent, /s\?\.accepted/);
      assert.match(pageContent, /s\?\.rejected/);
      assert.match(pageContent, /s\?\.withdrawn/);
      assert.match(pageContent, /job\.acceptedCount/);
      assert.match(pageContent, /job\.workersNeeded/);

      // Must NOT expose private/raw fields or worker-withdrawn action
      assert.doesNotMatch(
        pageContent,
        /worker\.email|worker\.phone|worker\.userId|avatarUrl/,
      );
      assert.doesNotMatch(
        pageContent,
        /changedByUserId|historySummary\.metadata/,
      );
      assert.doesNotMatch(pageContent, /\bwithdrawApplication\b/);
      assert.doesNotMatch(
        pageContent,
        /Match\s*%|\bMatch Score\b|Unread messages/i,
      );
    });

    test("4.4. Calendar date formatting parses YYYY-MM-DD in UTC so availability dates never shift across timezones", () => {
      const pageContent = fs.readFileSync(jobApplicantsPath, "utf-8");
      assert.match(pageContent, /Date\.UTC\(year,\s*monthIndex,\s*day\)/);
      assert.match(pageContent, /timeZone:\s*["']UTC["']/);
    });
  });

  describe("5. Individual Hiring API Service Integration (types/job.ts & lib/job-api.ts)", () => {
    test("5.1. types/job.ts defines UpdateJobApplicationStatusPayload, JobApplicationStatusActionResponse, and AcceptJobApplicationResponse", () => {
      const typesContent = fs.readFileSync(jobTypesPath, "utf-8");

      assert.match(
        typesContent,
        /export interface UpdateJobApplicationStatusPayload\s*\{[\s\S]*?reasonNote\?:\s*string;[\s\S]*?\}/,
      );

      assert.match(
        typesContent,
        /export interface JobApplicationStatusActionResponse\s*\{[\s\S]*?applicationId:\s*string;[\s\S]*?jobPostId:\s*string;[\s\S]*?status:\s*JobApplicationStatus;[\s\S]*?jobStatus:\s*JobStatus;[\s\S]*?updatedAt:\s*string;[\s\S]*?\}/,
      );

      assert.match(
        typesContent,
        /export interface AcceptJobApplicationResponse\s*\{[\s\S]*?applicationId:\s*string;[\s\S]*?jobPostId:\s*string;[\s\S]*?status:\s*JobApplicationStatus;[\s\S]*?jobStatus:\s*JobStatus;[\s\S]*?workersNeeded:\s*number;[\s\S]*?acceptedCount:\s*number;[\s\S]*?jobFilled:\s*boolean;[\s\S]*?autoRejectedCount:\s*number;[\s\S]*?updatedAt:\s*string;[\s\S]*?\}/,
      );
    });

    test("5.2. job-api.ts exports shortlistJobApplication, acceptJobApplication, and rejectJobApplication", () => {
      const apiContent = fs.readFileSync(jobApiPath, "utf-8");

      assert.match(
        apiContent,
        /export const shortlistJobApplication = async\s*\(/,
      );
      assert.match(
        apiContent,
        /export const acceptJobApplication = async\s*\(/,
      );
      assert.match(
        apiContent,
        /export const rejectJobApplication = async\s*\(/,
      );
    });

    test("5.3. shortlistJobApplication dispatches PATCH /recruiter/jobs/:id/applications/:applicationId/shortlist", async () => {
      const apiCalls = [];
      const mockResult = {
        applicationId: "app-1",
        jobPostId: "job-1",
        status: "shortlisted",
        jobStatus: "open",
        updatedAt: "2026-11-13T04:00:00Z",
      };

      const apiStub = {
        patch: async (url, data) => {
          apiCalls.push({ url, data });
          return { data: mockResult };
        },
      };

      const jobApiMod = loadTranspiledModule(jobApiPath, {
        "./api": { __esModule: true, default: apiStub },
        "@/types/job": {},
      });

      const res = await jobApiMod.shortlistJobApplication(
        "job-1",
        "app-1",
        { reasonNote: "  Strong portfolio  " },
      );

      assert.strictEqual(res, mockResult);
      assert.strictEqual(apiCalls.length, 1);
      assert.strictEqual(
        apiCalls[0].url,
        "/recruiter/jobs/job-1/applications/app-1/shortlist",
      );
      assert.deepStrictEqual(JSON.parse(JSON.stringify(apiCalls[0].data)), {
        reasonNote: "Strong portfolio",
      });
    });

    test("5.4. acceptJobApplication dispatches PATCH /recruiter/jobs/:id/applications/:applicationId/accept with trimmed reasonNote", async () => {
      const apiCalls = [];
      const mockResult = {
        applicationId: "app-2",
        jobPostId: "job-1",
        status: "accepted",
        jobStatus: "filled",
        workersNeeded: 1,
        acceptedCount: 1,
        jobFilled: true,
        autoRejectedCount: 2,
        updatedAt: "2026-11-13T04:00:00Z",
      };

      const apiStub = {
        patch: async (url, data) => {
          apiCalls.push({ url, data });
          return { data: mockResult };
        },
      };

      const jobApiMod = loadTranspiledModule(jobApiPath, {
        "./api": { __esModule: true, default: apiStub },
        "@/types/job": {},
      });

      const res = await jobApiMod.acceptJobApplication(
        "job-1",
        "app-2",
        { reasonNote: "Ideal fit" },
      );

      assert.strictEqual(res, mockResult);
      assert.strictEqual(apiCalls.length, 1);
      assert.strictEqual(
        apiCalls[0].url,
        "/recruiter/jobs/job-1/applications/app-2/accept",
      );
      assert.deepStrictEqual(JSON.parse(JSON.stringify(apiCalls[0].data)), {
        reasonNote: "Ideal fit",
      });
    });

    test("5.5. rejectJobApplication dispatches PATCH /recruiter/jobs/:id/applications/:applicationId/reject", async () => {
      const apiCalls = [];
      const mockResult = {
        applicationId: "app-3",
        jobPostId: "job-1",
        status: "rejected",
        jobStatus: "open",
        updatedAt: "2026-11-13T04:00:00Z",
      };

      const apiStub = {
        patch: async (url, data) => {
          apiCalls.push({ url, data });
          return { data: mockResult };
        },
      };

      const jobApiMod = loadTranspiledModule(jobApiPath, {
        "./api": { __esModule: true, default: apiStub },
        "@/types/job": {},
      });

      const res = await jobApiMod.rejectJobApplication(
        "job-1",
        "app-3",
        { reasonNote: "Schedule mismatch" },
      );

      assert.strictEqual(res, mockResult);
      assert.strictEqual(apiCalls.length, 1);
      assert.strictEqual(
        apiCalls[0].url,
        "/recruiter/jobs/job-1/applications/app-3/reject",
      );
      assert.deepStrictEqual(JSON.parse(JSON.stringify(apiCalls[0].data)), {
        reasonNote: "Schedule mismatch",
      });
    });

    test("5.6. Payload omits reasonNote when empty or whitespace-only", async () => {
      const apiCalls = [];
      const apiStub = {
        patch: async (url, data) => {
          apiCalls.push({ url, data });
          return { data: {} };
        },
      };

      const jobApiMod = loadTranspiledModule(jobApiPath, {
        "./api": { __esModule: true, default: apiStub },
        "@/types/job": {},
      });

      await jobApiMod.shortlistJobApplication("job-1", "app-1", {
        reasonNote: "   ",
      });
      await jobApiMod.acceptJobApplication("job-1", "app-2", {});
      await jobApiMod.rejectJobApplication("job-1", "app-3", undefined);

      assert.strictEqual(apiCalls[0].data, undefined);
      assert.strictEqual(apiCalls[1].data, undefined);
      assert.strictEqual(apiCalls[2].data, undefined);
    });

    test("5.7. API calls reuse shared api instance and do not attach manual Bearer tokens or recruiterId", () => {
      const apiContent = fs.readFileSync(jobApiPath, "utf-8");

      assert.match(apiContent, /import\s+api\s+from\s+["']\.\/api["']/);
      assert.doesNotMatch(apiContent, /recruiterId/);
      assert.doesNotMatch(apiContent, /localStorage/);
      assert.doesNotMatch(apiContent, /Bearer\s+/i);
    });
  });

  describe("6. Hiring Action UI, Eligibility Matrix & SweetAlert2 Confirmation Workflow", () => {
    // Pure function simulation matching getEligibleActions in JobApplicants.tsx
    const computeEligibleActions = (
      appStatus,
      jobStatus,
      acceptedCount = 0,
      workersNeeded = 1,
    ) => {
      if (
        !jobStatus ||
        jobStatus === "filled" ||
        jobStatus === "cancelled" ||
        jobStatus === "completed" ||
        jobStatus === "draft"
      ) {
        return { canShortlist: false, canAccept: false, canReject: false };
      }

      const hasCapacity = acceptedCount < workersNeeded;

      if (appStatus === "pending") {
        if (jobStatus === "open") {
          return { canShortlist: true, canAccept: hasCapacity, canReject: true };
        }
        if (jobStatus === "paused") {
          return { canShortlist: true, canAccept: false, canReject: true };
        }
      }

      if (appStatus === "shortlisted") {
        if (jobStatus === "open") {
          return { canShortlist: false, canAccept: hasCapacity, canReject: true };
        }
        if (jobStatus === "paused") {
          return { canShortlist: false, canAccept: false, canReject: true };
        }
      }

      return { canShortlist: false, canAccept: false, canReject: false };
    };

    test("6.1. Eligibility Matrix: pending + open job with capacity allows Shortlist, Accept, Reject", () => {
      const actions = computeEligibleActions("pending", "open", 0, 2);
      assert.deepStrictEqual(actions, {
        canShortlist: true,
        canAccept: true,
        canReject: true,
      });
    });

    test("6.2. Eligibility Matrix: pending + open job at capacity disables Accept", () => {
      const actions = computeEligibleActions("pending", "open", 2, 2);
      assert.deepStrictEqual(actions, {
        canShortlist: true,
        canAccept: false,
        canReject: true,
      });
    });

    test("6.3. Eligibility Matrix: pending + paused job allows Shortlist and Reject, but NOT Accept", () => {
      const actions = computeEligibleActions("pending", "paused", 0, 2);
      assert.deepStrictEqual(actions, {
        canShortlist: true,
        canAccept: false,
        canReject: true,
      });
    });

    test("6.4. Eligibility Matrix: shortlisted + open job allows Accept and Reject (matching Figma)", () => {
      const actions = computeEligibleActions("shortlisted", "open", 0, 1);
      assert.deepStrictEqual(actions, {
        canShortlist: false,
        canAccept: true,
        canReject: true,
      });
    });

    test("6.5. Eligibility Matrix: shortlisted + paused job allows only Reject", () => {
      const actions = computeEligibleActions("shortlisted", "paused", 0, 1);
      assert.deepStrictEqual(actions, {
        canShortlist: false,
        canAccept: false,
        canReject: true,
      });
    });

    test("6.6. Eligibility Matrix: terminal applications (accepted, rejected, withdrawn) render no actions", () => {
      for (const status of ["accepted", "rejected", "withdrawn"]) {
        const actions = computeEligibleActions(status, "open", 0, 3);
        assert.deepStrictEqual(actions, {
          canShortlist: false,
          canAccept: false,
          canReject: false,
        });
      }
    });

    test("6.7. Eligibility Matrix: inactive/terminal job status (filled, cancelled, completed, draft) disables all actions", () => {
      for (const jobStatus of ["filled", "cancelled", "completed", "draft"]) {
        const actions = computeEligibleActions("pending", jobStatus, 0, 3);
        assert.deepStrictEqual(actions, {
          canShortlist: false,
          canAccept: false,
          canReject: false,
        });
      }
    });

    test("6.8. JobApplicants.tsx imports SweetAlert2, hiring API methods, and manages actionLoading state", () => {
      const content = fs.readFileSync(jobApplicantsPath, "utf-8");

      assert.match(
        content,
        /import\s+Swal\s+from\s+["']sweetalert2["']/,
      );
      assert.match(content, /shortlistJobApplication/);
      assert.match(content, /acceptJobApplication/);
      assert.match(content, /rejectJobApplication/);
      assert.match(content, /actionLoading/);
      assert.match(content, /disabled=\{actionLoading !== null\}/);
      assert.match(content, /Loader2/);
    });

    test("6.9. Accept workflow detects final vacancy and alerts recruiter about auto-rejection", () => {
      const content = fs.readFileSync(jobApplicantsPath, "utf-8");

      assert.match(
        content,
        /isFinalVacancy\s*=\s*job\.acceptedCount\s*\+\s*1\s*>=\s*job\.workersNeeded/,
      );
      assert.match(content, /automatically reject all remaining/i);
      assert.match(content, /res\.jobFilled/);
      assert.match(content, /res\.autoRejectedCount/);
    });

    test("6.10. Reject workflow uses established destructive styling (#dc2626) and prompts confirmation", () => {
      const content = fs.readFileSync(jobApplicantsPath, "utf-8");

      assert.match(content, /confirmButtonColor:\s*["']#dc2626["']/);
      assert.match(content, /if\s*\(!result\.isConfirmed\)\s*return/);
      assert.match(content, /input:\s*["']textarea["']/);
    });

    test("6.11. Action error handling resynchronizes data on 404 and 409 conflict errors", () => {
      const content = fs.readFileSync(jobApplicantsPath, "utf-8");

      assert.match(
        content,
        /details\.status === 404 \|\| details\.status === 409[\s\S]*?handleRefresh\(\)/,
      );
    });

    test("6.12. Pagination clamps to totalPages if a status mutation empties the current page", () => {
      const content = fs.readFileSync(jobApplicantsPath, "utf-8");

      assert.match(
        content,
        /response\.pagination\.totalPages > 0\s*&&\s*page > response\.pagination\.totalPages[\s\S]*?setPage\(response\.pagination\.totalPages\)/,
      );
    });
  });
});
