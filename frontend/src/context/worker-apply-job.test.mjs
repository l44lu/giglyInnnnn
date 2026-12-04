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
    encodeURIComponent,
    queueMicrotask,
  };

  vm.runInNewContext(outputText, sandbox, { filename: filePath });
  return module.exports;
}

describe("Feature 3, Step 3: Worker Apply to a Job Frontend Implementation", () => {
  const jobTypesPath = path.resolve(__dirname, "../types/job.ts");
  const workerApiPath = path.resolve(__dirname, "../lib/worker-api.ts");
  const applyModalPath = path.resolve(
    __dirname,
    "../components/worker/job-discovery/ApplyJobModal.tsx",
  );
  const discoveryIndexPath = path.resolve(
    __dirname,
    "../components/worker/job-discovery/index.ts",
  );
  const jobCardPath = path.resolve(
    __dirname,
    "../components/worker/job-discovery/JobCard.tsx",
  );
  const jobDetailsModalPath = path.resolve(
    __dirname,
    "../components/worker/job-discovery/JobDetailsModal.tsx",
  );
  const findJobsPagePath = path.resolve(
    __dirname,
    "../pages/worker/FindJobs.tsx",
  );

  // =========================================================================
  // Section 1: Application Types & Response Contract
  // =========================================================================
  describe("1. Application Types & Backend Contract Alignment", () => {
    test("1.1. types/job.ts exports JobApplicationStatus matching backend statuses", () => {
      assert.strictEqual(fs.existsSync(jobTypesPath), true);
      const content = fs.readFileSync(jobTypesPath, "utf-8");

      assert.match(
        content,
        /export const JobApplicationStatus\s*=\s*\{[\s\S]*?PENDING:\s*["']pending["'][\s\S]*?SHORTLISTED:\s*["']shortlisted["'][\s\S]*?ACCEPTED:\s*["']accepted["'][\s\S]*?REJECTED:\s*["']rejected["'][\s\S]*?WITHDRAWN:\s*["']withdrawn["'][\s\S]*?\}\s*as const;/,
        "JobApplicationStatus must mirror backend lowercase status enum values",
      );

      assert.match(
        content,
        /export type JobApplicationStatus\s*=\s*\(typeof JobApplicationStatus\)\[keyof typeof JobApplicationStatus\];/,
        "JobApplicationStatus union type must be exported",
      );
    });

    test("1.2. types/job.ts exports ApplyJobPayload with optional fields and no internal fields", () => {
      const content = fs.readFileSync(jobTypesPath, "utf-8");

      assert.match(
        content,
        /export interface ApplyJobPayload\s*\{[\s\S]*?expectedPay\?:\s*number\s*\|\s*null;[\s\S]*?availableDate\?:\s*string\s*\|\s*null;[\s\S]*?timezoneOffsetMinutes\?:\s*number\s*\|\s*null;[\s\S]*?\}/,
        "ApplyJobPayload must declare optional expectedPay, availableDate, and timezoneOffsetMinutes",
      );

      const payloadBlock = content.match(
        /export interface ApplyJobPayload\s*\{[\s\S]*?\}/,
      )?.[0];
      assert.ok(payloadBlock, "ApplyJobPayload block must exist");
      assert.doesNotMatch(
        payloadBlock,
        /workerId|status/,
        "ApplyJobPayload must not contain workerId or status",
      );
    });

    test("1.3. types/job.ts exports JobApplicationResponse matching backend DTO without workerId", () => {
      const content = fs.readFileSync(jobTypesPath, "utf-8");

      assert.match(
        content,
        /export interface JobApplicationResponse\s*\{[\s\S]*?id:\s*string;[\s\S]*?jobPostId:\s*string;[\s\S]*?status:\s*JobApplicationStatus;[\s\S]*?expectedPay:\s*number\s*\|\s*null;[\s\S]*?availableDate:\s*string\s*\|\s*null;[\s\S]*?appliedAt:\s*string;[\s\S]*?updatedAt:\s*string;[\s\S]*?\}/,
        "JobApplicationResponse must define exact backend fields",
      );

      const responseBlock = content.match(
        /export interface JobApplicationResponse\s*\{[\s\S]*?\}/,
      )?.[0];
      assert.ok(responseBlock, "JobApplicationResponse block must exist");
      assert.doesNotMatch(
        responseBlock,
        /workerId|userId/,
        "JobApplicationResponse must not expose workerId or userId",
      );
    });
  });

  // =========================================================================
  // Section 2: API Method & Runtime Validation Helpers (Executed via VM)
  // =========================================================================
  describe("2. worker-api.ts Application API & Validation Logic", () => {
    function loadWorkerApiWithMock(postMock) {
      const mockClient = { get: async () => ({}), post: postMock };
      const apiStub = {
        __esModule: true,
        default: mockClient,
        api: mockClient,
      };
      return loadTranspiledModule(workerApiPath, {
        axios: { isAxiosError: () => false },
        "./api": apiStub,
        "@/lib/api": apiStub,
        "@/types/job": {
          JobSortBy: { RECENT: "recent" },
        },
      });
    }

    test("2.1. applyForJob sends POST /worker/jobs/:id/apply with optional/empty payload using shared api", async () => {
      const calls = [];
      const mockResponse = {
        id: "app-1",
        jobPostId: "job-123",
        status: "pending",
        expectedPay: null,
        availableDate: null,
        appliedAt: "2026-11-12T05:00:00.000Z",
        updatedAt: "2026-11-12T05:00:00.000Z",
      };

      const workerApi = loadWorkerApiWithMock(async (url, body) => {
        calls.push({ url, body: { ...body } });
        return { data: mockResponse };
      });

      const emptyResult = await workerApi.applyForJob("  job-123  ");
      assert.deepStrictEqual(emptyResult, mockResponse);
      assert.strictEqual(calls.length, 1);
      assert.strictEqual(calls[0].url, "/worker/jobs/job-123/apply");
      assert.deepStrictEqual(calls[0].body, {});

      await workerApi.applyForJob("job-123", {
        expectedPay: 145.5,
        availableDate: "2026-12-01",
      });
      assert.strictEqual(calls.length, 2);
      assert.strictEqual(calls[1].body.expectedPay, 145.5);
      assert.strictEqual(calls[1].body.availableDate, "2026-12-01");
      assert.strictEqual(
        typeof calls[1].body.timezoneOffsetMinutes,
        "number",
        "applyForJob must attach browser timezoneOffsetMinutes when availableDate is sent",
      );

      await workerApi.applyForJob("job-123", {
        expectedPay: 145.5,
        availableDate: "2026-12-01",
        timezoneOffsetMinutes: 480,
      });
      assert.strictEqual(calls.length, 3);
      assert.deepStrictEqual(calls[2].body, {
        expectedPay: 145.5,
        availableDate: "2026-12-01",
        timezoneOffsetMinutes: 480,
      });
    });

    test("2.2. applyForJob never transmits workerId or status even if passed unexpectedly", async () => {
      const sentBodies = [];
      const workerApi = loadWorkerApiWithMock(async (_url, body) => {
        sentBodies.push({ ...body });
        return { data: { id: "app-2" } };
      });

      await workerApi.applyForJob("job-xyz", {
        expectedPay: 80,
        availableDate: "2026-12-15",
        timezoneOffsetMinutes: -540,
        workerId: "spoofed-worker",
        status: "accepted",
      });

      assert.deepStrictEqual(sentBodies[0], {
        expectedPay: 80,
        availableDate: "2026-12-15",
        timezoneOffsetMinutes: -540,
      });
      assert.strictEqual("workerId" in sentBodies[0], false);
      assert.strictEqual("status" in sentBodies[0], false);
    });

    test("2.3. validateExpectedPay allows blank, positive <= 2 decimals, and max 99999999.99 while rejecting invalid values", () => {
      const workerApi = loadWorkerApiWithMock(async () => ({ data: {} }));

      // Valid cases
      assert.deepStrictEqual(
        { ...workerApi.validateExpectedPay("") },
        { error: null },
      );
      assert.deepStrictEqual(
        { ...workerApi.validateExpectedPay("   ") },
        { error: null },
      );
      assert.deepStrictEqual(
        { ...workerApi.validateExpectedPay("0.01") },
        { value: 0.01, error: null },
      );
      assert.deepStrictEqual(
        { ...workerApi.validateExpectedPay("150") },
        { value: 150, error: null },
      );
      assert.deepStrictEqual(
        { ...workerApi.validateExpectedPay("25.5") },
        { value: 25.5, error: null },
      );
      assert.deepStrictEqual(
        { ...workerApi.validateExpectedPay("99999999.99") },
        { value: 99999999.99, error: null },
      );

      // Invalid cases
      assert.strictEqual(
        workerApi.validateExpectedPay("0").error,
        "Expected pay must be greater than 0.",
      );
      assert.strictEqual(
        workerApi.validateExpectedPay("-25").error,
        "Expected pay must be greater than 0.",
      );
      assert.strictEqual(
        workerApi.validateExpectedPay("25.123").error,
        "Expected pay can have at most 2 decimal places.",
      );
      assert.strictEqual(
        workerApi.validateExpectedPay("100000000").error,
        "Expected pay cannot exceed $99,999,999.99.",
      );
      assert.strictEqual(
        workerApi.validateExpectedPay("1e-5").error,
        "Expected pay must be a valid number.",
      );
      assert.strictEqual(
        workerApi.validateExpectedPay("50.").error,
        "Expected pay must be a valid number.",
      );
    });

    test("2.4. validateAvailableDate & getTodayDateString handle today/future cleanly without timezone off-by-one bugs", () => {
      const workerApi = loadWorkerApiWithMock(async () => ({ data: {} }));

      const sampleLocalDate = new Date(2026, 10, 12, 23, 55, 0); // Nov 12, 2026 23:55 local
      const today = workerApi.getTodayDateString(sampleLocalDate);
      assert.strictEqual(today, "2026-11-12");

      // Blank is optional
      assert.strictEqual(workerApi.validateAvailableDate("", today), null);
      assert.strictEqual(workerApi.validateAvailableDate("   ", today), null);

      // Today and future valid
      assert.strictEqual(
        workerApi.validateAvailableDate("2026-11-12", today),
        null,
      );
      assert.strictEqual(
        workerApi.validateAvailableDate("2026-11-13", today),
        null,
      );
      assert.strictEqual(
        workerApi.validateAvailableDate("2027-01-01", today),
        null,
      );

      // Past rejected
      assert.strictEqual(
        workerApi.validateAvailableDate("2026-11-11", today),
        "Available date cannot be in the past.",
      );

      // Invalid calendar date rejected
      assert.strictEqual(
        workerApi.validateAvailableDate("2026-02-30", today),
        "Please enter a valid calendar date.",
      );

      // Bad format rejected
      assert.strictEqual(
        workerApi.validateAvailableDate("12-11-2026", today),
        "Available date must be in YYYY-MM-DD format.",
      );
    });

    test("2.5. worker-api.ts does NOT create private Axios instances or touch localStorage", () => {
      const content = fs.readFileSync(workerApiPath, "utf-8");
      assert.doesNotMatch(content, /axios\.create\(/);
      assert.doesNotMatch(content, /localStorage|sessionStorage/);
      assert.doesNotMatch(content, /Bearer\s+/i);
    });

    test("2.6. Frontend and backend agree across positive offsets, negative offsets, UTC, and midnight boundaries", () => {
      const workerApi = loadWorkerApiWithMock(async () => ({ data: {} }));
      const backendDtoPath = path.resolve(
        __dirname,
        "../../../backend/src/application/dto/job-discovery/apply-job-input.dto.ts",
      );
      const identityDecorator = () => () => {};
      const backendDtoModule = loadTranspiledModule(backendDtoPath, {
        "class-validator": {
          IsInt: identityDecorator,
          IsNumber: identityDecorator,
          IsOptional: identityDecorator,
          Max: identityDecorator,
          Min: identityDecorator,
          Validate: identityDecorator,
          ValidateIf: identityDecorator,
          ValidatorConstraint: identityDecorator,
        },
        "class-transformer": {
          Type: identityDecorator,
        },
      });

      const scenarios = [
        // Negative UTC offset (UTC-8, offset +480): 2026-11-12 04:00Z === 2026-11-11 20:00 local
        {
          label: "UTC-8 evening (UTC already next day)",
          instant: new Date("2026-11-12T04:00:00.000Z"),
          offset: 480,
          expectedToday: "2026-11-11",
          pastDate: "2026-11-10",
          futureDate: "2026-11-12",
        },
        // Positive UTC offset (UTC+9, offset -540): 2026-11-12 20:00Z === 2026-11-13 05:00 local
        {
          label: "UTC+9 early morning (local already tomorrow)",
          instant: new Date("2026-11-12T20:00:00.000Z"),
          offset: -540,
          expectedToday: "2026-11-13",
          pastDate: "2026-11-12",
          futureDate: "2026-11-14",
        },
        // Positive fractional UTC offset (UTC+5:30, offset -330): 2026-11-12 18:30Z === 2026-11-13 00:00 local
        {
          label: "UTC+5:30 exact local midnight",
          instant: new Date("2026-11-12T18:30:00.000Z"),
          offset: -330,
          expectedToday: "2026-11-13",
          pastDate: "2026-11-12",
          futureDate: "2026-11-14",
        },
        // UTC timezone (offset 0): 1ms before UTC midnight
        {
          label: "UTC 1ms before midnight",
          instant: new Date("2026-11-12T23:59:59.999Z"),
          offset: 0,
          expectedToday: "2026-11-12",
          pastDate: "2026-11-11",
          futureDate: "2026-11-13",
        },
        // Negative UTC offset midnight boundary (UTC-5, offset +300): 1ms before vs exact midnight
        {
          label: "UTC-5 1ms before local midnight",
          instant: new Date("2026-11-12T04:59:59.999Z"),
          offset: 300,
          expectedToday: "2026-11-11",
          pastDate: "2026-11-10",
          futureDate: "2026-11-12",
        },
        {
          label: "UTC-5 exact local midnight",
          instant: new Date("2026-11-12T05:00:00.000Z"),
          offset: 300,
          expectedToday: "2026-11-12",
          pastDate: "2026-11-11",
          futureDate: "2026-11-13",
        },
      ];

      for (const s of scenarios) {
        const frontendToday = workerApi.getTodayDateString(s.instant, s.offset);
        const backendTodayDate = backendDtoModule.getTodayDateUtcForOffset(
          s.offset,
          s.instant,
        );
        const backendToday = backendTodayDate.toISOString().slice(0, 10);

        assert.strictEqual(
          frontendToday,
          s.expectedToday,
          `Frontend today mismatch for ${s.label}`,
        );
        assert.strictEqual(
          backendToday,
          s.expectedToday,
          `Backend today mismatch for ${s.label}`,
        );

        // Today allowed by both frontend and backend
        assert.strictEqual(
          workerApi.validateAvailableDate(s.expectedToday, frontendToday),
          null,
          `Frontend must allow today for ${s.label}`,
        );
        assert.strictEqual(
          backendDtoModule.parseCalendarDateString(s.expectedToday) >=
            backendTodayDate,
          true,
          `Backend must allow today for ${s.label}`,
        );

        // Future allowed by both frontend and backend
        assert.strictEqual(
          workerApi.validateAvailableDate(s.futureDate, frontendToday),
          null,
          `Frontend must allow future for ${s.label}`,
        );
        assert.strictEqual(
          backendDtoModule.parseCalendarDateString(s.futureDate) >=
            backendTodayDate,
          true,
          `Backend must allow future for ${s.label}`,
        );

        // Past rejected by both frontend and backend
        assert.strictEqual(
          workerApi.validateAvailableDate(s.pastDate, frontendToday),
          "Available date cannot be in the past.",
          `Frontend must reject past for ${s.label}`,
        );
        assert.strictEqual(
          backendDtoModule.parseCalendarDateString(s.pastDate) >=
            backendTodayDate,
          false,
          `Backend must reject past for ${s.label}`,
        );
      }
    });
  });

  // =========================================================================
  // Section 3: Error Handling & User-Friendly Messages (Executed via VM)
  // =========================================================================
  describe("3. Backend Error Mapping & Security Sanitization", () => {
    function loadApplyModalHelpers() {
      const createElement = () => null;
      const noop = () => {};
      return loadTranspiledModule(applyModalPath, {
        react: {
          default: { createElement },
          useState: (init) => [init, noop],
          useEffect: noop,
          useCallback: (fn) => fn,
          useRef: (init) => ({ current: init }),
        },
        "react/jsx-runtime": {
          jsx: createElement,
          jsxs: createElement,
          Fragment: "Fragment",
        },
        axios: {
          default: {
            isAxiosError: (err) => Boolean(err && err.isAxiosError),
          },
          isAxiosError: (err) => Boolean(err && err.isAxiosError),
        },
        "lucide-react": new Proxy({}, { get: () => createElement }),
        "@/types/job": {
          PaymentStructure: { FIXED: "fixed", HOURLY: "hourly" },
          WorkType: { LOCAL: "local", REMOTE: "remote" },
        },
        "@/lib/worker-api": {
          applyForJob: async () => ({}),
          MAX_EXPECTED_PAY: 99999999.99,
          getTodayDateString: () => "2026-11-12",
          validateExpectedPay: () => ({ error: null }),
          validateAvailableDate: () => null,
        },
        "./JobCard": {
          formatCompensation: () => ({ amount: "$100", label: "Fixed" }),
        },
      });
    }

    test("3.1. extractApplyErrorMessage maps 409 duplicate application and 409 non-open job accurately", () => {
      const { extractApplyErrorMessage } = loadApplyModalHelpers();

      assert.strictEqual(
        extractApplyErrorMessage({
          isAxiosError: true,
          response: {
            status: 409,
            data: { message: "You have already applied for this job" },
          },
        }),
        "You have already applied for this job.",
      );

      assert.strictEqual(
        extractApplyErrorMessage({
          isAxiosError: true,
          response: {
            status: 409,
            data: { message: "Cannot apply to a job that is not open" },
          },
        }),
        "This job is no longer open for applications.",
      );
    });

    test("3.2. extractApplyErrorMessage maps 404 missing worker profile and missing job accurately", () => {
      const { extractApplyErrorMessage } = loadApplyModalHelpers();

      assert.strictEqual(
        extractApplyErrorMessage({
          isAxiosError: true,
          response: {
            status: 404,
            data: {
              message:
                "Worker profile not found. Please complete your profile before applying.",
            },
          },
        }),
        "Please complete your worker profile before applying for jobs.",
      );

      assert.strictEqual(
        extractApplyErrorMessage({
          isAxiosError: true,
          response: {
            status: 404,
            data: { message: "Job post not found" },
          },
        }),
        "This job posting could not be found or is no longer available.",
      );
    });

    test("3.3. extractApplyErrorMessage maps 400 validation, 401 auth, 403 role, network, and never leaks internal errors", () => {
      const { extractApplyErrorMessage } = loadApplyModalHelpers();

      assert.strictEqual(
        extractApplyErrorMessage({
          isAxiosError: true,
          response: {
            status: 400,
            data: { message: ["expectedPay must be greater than 0"] },
          },
        }),
        "expectedPay must be greater than 0",
      );

      // Matches backend HttpExceptionFilter envelope: { message: "Validation failed", errors: [...] }
      assert.strictEqual(
        extractApplyErrorMessage({
          isAxiosError: true,
          response: {
            status: 400,
            data: {
              success: false,
              statusCode: 400,
              message: "Validation failed",
              errors: [
                "availableDate must be a valid calendar date in YYYY-MM-DD format and cannot be in the past",
              ],
              data: null,
            },
          },
        }),
        "availableDate must be a valid calendar date in YYYY-MM-DD format and cannot be in the past",
      );

      assert.strictEqual(
        extractApplyErrorMessage({
          isAxiosError: true,
          response: { status: 401, data: {} },
        }),
        "Your session has expired. Please sign in again to apply.",
      );

      assert.strictEqual(
        extractApplyErrorMessage({
          isAxiosError: true,
          response: { status: 403, data: {} },
        }),
        "Only worker accounts can apply for jobs.",
      );

      assert.strictEqual(
        extractApplyErrorMessage({
          isAxiosError: true,
          message: "Network Error",
        }),
        "Network error. Please check your connection and try again.",
      );

      // Must NOT expose internal technical error details on 500 or runtime exception
      const serverMsg = extractApplyErrorMessage({
        isAxiosError: true,
        response: {
          status: 500,
          data: { message: "PrismaClientKnownRequestError: constraint xyz" },
        },
      });
      assert.strictEqual(
        serverMsg,
        "Failed to submit application. Please try again.",
      );
      assert.doesNotMatch(serverMsg, /Prisma|constraint/i);

      const unknownMsg = extractApplyErrorMessage(
        new Error("TypeError: Cannot read properties of undefined"),
      );
      assert.strictEqual(
        unknownMsg,
        "An unexpected error occurred while submitting your application.",
      );
      assert.doesNotMatch(unknownMsg, /TypeError|undefined/i);
    });
  });

  // =========================================================================
  // Section 4: ApplyJobModal Component Structure, Layering & Duplicate Submit Guard
  // =========================================================================
  describe("4. ApplyJobModal UI, Validation & Lifecycle Conformance", () => {
    test("4.1. ApplyJobModal exists and is exported from job-discovery index.ts", () => {
      assert.strictEqual(fs.existsSync(applyModalPath), true);
      const indexContent = fs.readFileSync(discoveryIndexPath, "utf-8");

      assert.match(
        indexContent,
        /export\s+\*\s+from\s+["']\.\/ApplyJobModal["']/,
        "job-discovery/index.ts must re-export ApplyJobModal",
      );
    });

    test("4.2. ApplyJobModal supports both JobDiscoveryItem and WorkerJobDetails and renders job summary", () => {
      const content = fs.readFileSync(applyModalPath, "utf-8");

      assert.match(
        content,
        /export interface ApplyJobModalProps\s*\{[\s\S]*?job:\s*JobDiscoveryItem\s*\|\s*WorkerJobDetails\s*\|\s*null;[\s\S]*?isOpen:\s*boolean;[\s\S]*?onClose:\s*\(\)\s*=>\s*void;[\s\S]*?onSuccess\?:\s*\(application:\s*JobApplicationResponse\)\s*=>\s*void;[\s\S]*?\}/,
        "ApplyJobModalProps must support JobDiscoveryItem | WorkerJobDetails",
      );

      assert.match(content, /data-testid=["']apply-job-summary["']/);
      assert.match(content, /data-testid=["']apply-job-title["']/);
      assert.match(content, /data-testid=["']apply-job-company["']/);
      assert.match(content, /data-testid=["']apply-job-location["']/);
      assert.match(content, /data-testid=["']apply-job-compensation["']/);
      assert.match(content, /Independent Recruiter/);
      assert.match(content, /formatCompensation\(job\)/);
    });

    test("4.3. Expected pay label reflects hourly vs fixed paymentStructure and both inputs are optional", () => {
      const content = fs.readFileSync(applyModalPath, "utf-8");

      assert.match(
        content,
        /Expected hourly rate \(optional\)/,
        "Must label expected pay as hourly rate for HOURLY jobs",
      );
      assert.match(
        content,
        /Expected fixed pay \(optional\)/,
        "Must label expected pay as fixed pay for FIXED jobs",
      );
      assert.match(
        content,
        /Available date \(optional\)/,
        "Must label available date as optional",
      );
      assert.match(content, /min=\{todayDateString\}/);
      assert.match(content, /noValidate/);
    });

    test("4.4. Prevents duplicate submissions with disabled state and synchronous isSubmittingRef guard", () => {
      const content = fs.readFileSync(applyModalPath, "utf-8");

      assert.match(
        content,
        /const isSubmittingRef = useRef<boolean>\(false\);/,
      );
      assert.match(
        content,
        /if\s*\(!job\s*\|\|\s*isSubmitting\s*\|\|\s*isSubmittingRef\.current\)\s*return;/,
      );
      assert.match(content, /isSubmittingRef\.current = true;/);
      assert.match(content, /disabled=\{isSubmitting\}/);
      assert.match(content, /Submitting\.\.\./);
      assert.match(content, /Submit Application/);
    });

    test("4.5. Implements z-[60] layering, capture-phase Escape, backdrop dismiss, and safe body scroll restore", () => {
      const content = fs.readFileSync(applyModalPath, "utf-8");

      assert.match(content, /z-\[60\]/);
      assert.match(content, /onClick=\{handleClose\}/);
      assert.match(content, /e\.stopPropagation\(\)/);
      assert.match(content, /e\.stopImmediatePropagation\(\)/);
      assert.match(
        content,
        /window\.addEventListener\(["']keydown["'],\s*handleKeyDown,\s*true\)/,
      );
      assert.match(
        content,
        /document\.querySelector\(['"]\[role="dialog"\]\[aria-modal="true"\]['"]\)/,
      );
    });
  });

  // =========================================================================
  // Section 5: FindJobs, JobCard & JobDetailsModal Integration + State Preservation
  // =========================================================================
  describe("5. Dual Entry Points, Success Flow & Discovery Regression", () => {
    test("5.1. JobCard and JobDetailsModal expose entry-point Apply buttons wired to onApply", () => {
      const cardContent = fs.readFileSync(jobCardPath, "utf-8");
      const detailsContent = fs.readFileSync(jobDetailsModalPath, "utf-8");

      assert.match(cardContent, /onClick=\{\(\)\s*=>\s*onApply\?\.\(item\)\}/);
      assert.match(cardContent, /Apply Now/);

      assert.match(detailsContent, /data-testid=["']btn-apply-job["']/);
      assert.match(
        detailsContent,
        /onClick=\{\(\)\s*=>\s*onApply\?\.\(job\)\}/,
      );
      assert.match(detailsContent, /Apply for this Job/);
    });

    test("5.2. FindJobs.tsx connects both Entry Point 1 (JobCard) and Entry Point 2 (JobDetailsModal) to ApplyJobModal", () => {
      const pageContent = fs.readFileSync(findJobsPagePath, "utf-8");

      assert.match(pageContent, /ApplyJobModal/);
      assert.match(
        pageContent,
        /const \[applyingJob,\s*setApplyingJob\] = useState<\s*JobDiscoveryItem\s*\|\s*WorkerJobDetails\s*\|\s*null\s*>\(null\);/,
      );
      assert.match(
        pageContent,
        /const handleApply = useCallback\(\(item: JobDiscoveryItem\) => \{\s*setApplyingJob\(item\);\s*\}, \[\]\);/,
      );
      assert.match(
        pageContent,
        /const handleApplyFromDetails = useCallback\(\(details: WorkerJobDetails\) => \{\s*setApplyingJob\(details\);\s*\}, \[\]\);/,
      );
      assert.match(pageContent, /onApply=\{handleApply\}/);
      assert.match(pageContent, /onApply=\{handleApplyFromDetails\}/);
      assert.match(
        pageContent,
        /<ApplyJobModal[\s\S]*?isOpen=\{Boolean\(applyingJob\)\}[\s\S]*?job=\{applyingJob\}[\s\S]*?onClose=\{\(\) => setApplyingJob\(null\)\}[\s\S]*?onSuccess=\{handleApplySuccess\}/,
      );
    });

    test("5.3. Successful application closes modals and triggers Toast without resetting search, filters, or pagination", () => {
      const pageContent = fs.readFileSync(findJobsPagePath, "utf-8");

      const successHandlerMatch = pageContent.match(
        /const handleApplySuccess = useCallback\(\(\) => \{[\s\S]*?\}, \[\]\);/,
      )?.[0];
      assert.ok(successHandlerMatch, "handleApplySuccess must be defined");

      assert.match(successHandlerMatch, /setApplyingJob\(null\);/);
      assert.match(successHandlerMatch, /setSelectedJobId\(null\);/);
      assert.match(successHandlerMatch, /Toast\.fire\(/);
      assert.match(
        successHandlerMatch,
        /title:\s*["']Application submitted successfully["']/,
      );

      // Must NOT reset discovery filters, search, or pagination
      assert.doesNotMatch(
        successHandlerMatch,
        /setSearch|setPage|setSelectedCategoryId|setWorkType|setPaymentStructure|setMinPay|setMaxPay|setLocation|setSortBy/,
        "handleApplySuccess must preserve existing search, filters, and pagination state",
      );
    });

    test("5.4. Discovery UI components and security invariants remain intact", () => {
      const applyContent = fs.readFileSync(applyModalPath, "utf-8");
      const pageContent = fs.readFileSync(findJobsPagePath, "utf-8");

      assert.doesNotMatch(
        applyContent + pageContent,
        /localStorage|sessionStorage/,
      );
      assert.doesNotMatch(applyContent + pageContent, /Bearer\s+/i);
      assert.doesNotMatch(applyContent, /axios\.create\(/);
    });
  });
});
