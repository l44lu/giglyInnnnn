import test, { describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadTranspiledModule(
  filePath,
  stubs = {},
  customWindow = null,
  customCrypto = undefined,
) {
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

  const win = customWindow || {
    dispatchEvent: () => true,
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  const resolvedCrypto =
    customCrypto !== undefined ? customCrypto : globalThis.crypto;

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
    AbortSignal,
    crypto: resolvedCrypto,
    globalThis: {
      crypto: resolvedCrypto,
    },
    CustomEvent: class CustomEvent {
      constructor(type, eventInitDict) {
        this.type = type;
        this.detail = eventInitDict?.detail;
      }
    },
    window: win,
    FormData: class FormData {
      append() {}
    },
  };

  const fn = new Function(
    "module",
    "exports",
    "require",
    "console",
    "Date",
    "Math",
    "Number",
    "String",
    "Boolean",
    "Array",
    "Object",
    "RegExp",
    "Promise",
    "Error",
    "AbortSignal",
    "crypto",
    "globalThis",
    "CustomEvent",
    "window",
    "FormData",
    outputText,
  );

  fn(
    sandbox.module,
    sandbox.exports,
    sandbox.require,
    sandbox.console,
    sandbox.Date,
    sandbox.Math,
    sandbox.Number,
    sandbox.String,
    sandbox.Boolean,
    sandbox.Array,
    sandbox.Object,
    sandbox.RegExp,
    sandbox.Promise,
    sandbox.Error,
    sandbox.AbortSignal,
    sandbox.crypto,
    sandbox.globalThis,
    sandbox.CustomEvent,
    sandbox.window,
    sandbox.FormData,
  );

  return sandbox.module.exports;
}

describe("Phase 1, Step 2: Session Version Uniqueness & Nonce Correction", () => {
  const workerApiPath = path.resolve(__dirname, "../lib/worker-api.ts");
  const recruiterApiPath = path.resolve(__dirname, "../lib/recruiter-api.ts");

  const defaultStubs = (mockApi = {}) => {
    const apiExport = Object.assign(mockApi, {
      __esModule: true,
      api: mockApi,
      default: mockApi,
      baseURL: "http://localhost:3000",
    });

    return {
      axios: {
        isAxiosError: (err) => Boolean(err?.response),
        isCancel: (err) =>
          err?.name === "CanceledError" || err?.name === "AbortError",
      },
      "./api": apiExport,
      "@/lib/api": apiExport,
      "./worker-api": {
        __esModule: true,
        getSkillsCatalog: async () => [],
      },
      "@/types/job": {
        __esModule: true,
      },
      "@/types/recruiter-profile": {
        __esModule: true,
      },
    };
  };

  describe("1. Worker API Client: Nonce + Monotonic Counter Session Isolation", () => {
    test("1.1. worker-api.ts exports resetAvatarVersion, getAvatarVersion, setAvatarVersion, and fetchWorkerAvatarBlob", () => {
      const apiModule = loadTranspiledModule(workerApiPath, defaultStubs());

      assert.strictEqual(typeof apiModule.resetAvatarVersion, "function");
      assert.strictEqual(typeof apiModule.getAvatarVersion, "function");
      assert.strictEqual(typeof apiModule.setAvatarVersion, "function");
      assert.strictEqual(typeof apiModule.fetchWorkerAvatarBlob, "function");
      assert.strictEqual(
        typeof apiModule.getAuthenticatedAvatarUrl,
        "function",
      );
    });

    test("1.2. Initial session avatar version is composed of a non-empty nonce and initial counter", () => {
      const apiModule = loadTranspiledModule(workerApiPath, defaultStubs());

      const initialVersion = String(apiModule.getAvatarVersion());
      assert.ok(
        initialVersion.includes("-"),
        `Expected version string to contain hyphen delimiter, got "${initialVersion}"`,
      );

      const lastHyphen = initialVersion.lastIndexOf("-");
      const nonce = initialVersion.substring(0, lastHyphen);
      const counterStr = initialVersion.substring(lastHyphen + 1);

      assert.ok(nonce.length >= 8, `Nonce "${nonce}" must be at least 8 chars`);
      assert.strictEqual(counterStr, "1", "Initial counter must be 1");
    });

    test("1.3. resetAvatarVersion() produces monotonically increasing versions without wrapping after 1,000 increments", () => {
      const apiModule = loadTranspiledModule(workerApiPath, defaultStubs());

      const initial = String(apiModule.getAvatarVersion());
      const lastHyphen = initial.lastIndexOf("-");
      const sessionNonce = initial.substring(0, lastHyphen);

      const seenVersions = new Set([initial]);
      let previousCounter = 1;

      // Rotate 1,500 times to test beyond the previous 1,000 limit
      const iterations = 1500;
      for (let i = 2; i <= iterations + 1; i++) {
        const nextVersion = String(apiModule.resetAvatarVersion());

        assert.ok(
          !seenVersions.has(nextVersion),
          `Version "${nextVersion}" was reused at iteration ${i}`,
        );
        seenVersions.add(nextVersion);

        const currentHyphen = nextVersion.lastIndexOf("-");
        const currentNonce = nextVersion.substring(0, currentHyphen);
        const currentCounter = Number(nextVersion.substring(currentHyphen + 1));

        assert.strictEqual(
          currentNonce,
          sessionNonce,
          "Nonce must remain stable within a session",
        );
        assert.strictEqual(
          currentCounter,
          previousCounter + 1,
          `Counter did not monotonically increment at iteration ${i}`,
        );

        previousCounter = currentCounter;
      }

      assert.strictEqual(
        seenVersions.size,
        iterations + 1,
        "Every single rotation must be globally unique within the session",
      );
      assert.strictEqual(
        previousCounter,
        1501,
        "Counter reached 1501 without wrapping",
      );
    });

    test("1.4. Session namespaces differ across independently initialized module instances (reload isolation)", () => {
      const sessionA = loadTranspiledModule(workerApiPath, defaultStubs());
      const sessionB = loadTranspiledModule(workerApiPath, defaultStubs());

      const verA = String(sessionA.getAvatarVersion());
      const verB = String(sessionB.getAvatarVersion());

      assert.notStrictEqual(
        verA,
        verB,
        "Two independent sessions must not produce identical initial versions",
      );

      const nonceA = verA.substring(0, verA.lastIndexOf("-"));
      const nonceB = verB.substring(0, verB.lastIndexOf("-"));

      assert.notStrictEqual(
        nonceA,
        nonceB,
        "Two independent sessions must have distinct random nonces",
      );
    });

    test("1.5. getAuthenticatedAvatarUrl applies rotated session version and respects explicit version overrides", () => {
      const apiModule = loadTranspiledModule(workerApiPath, defaultStubs());

      const v1 = String(apiModule.getAvatarVersion());
      const url1 = apiModule.getAuthenticatedAvatarUrl(
        "/worker/profile/avatar",
      );
      assert.strictEqual(
        url1,
        `http://localhost:3000/worker/profile/avatar?v=${v1}`,
        "Implicit version should match current session version",
      );

      const v2 = String(apiModule.resetAvatarVersion());
      const url2 = apiModule.getAuthenticatedAvatarUrl(
        "/worker/profile/avatar",
      );
      assert.strictEqual(
        url2,
        `http://localhost:3000/worker/profile/avatar?v=${v2}`,
        "After reset, implicit version URL must update to the new session version",
      );
      assert.notStrictEqual(
        url1,
        url2,
        "Consecutive session rotations must produce different URLs",
      );

      // Explicit version override (number or string)
      const explicitUrl = apiModule.getAuthenticatedAvatarUrl(
        "/worker/profile/avatar",
        "custom-nonce-123",
      );
      assert.strictEqual(
        explicitUrl,
        "http://localhost:3000/worker/profile/avatar?v=custom-nonce-123",
        "Explicit version should override session version",
      );

      // Safe null handling
      assert.strictEqual(apiModule.getAuthenticatedAvatarUrl(null), null);
      assert.strictEqual(apiModule.getAuthenticatedAvatarUrl("   "), null);
    });

    test("1.6. resetAvatarVersion dispatches gigly:avatar-version-updated window event with new version", () => {
      let dispatchedEvent = null;
      const win = {
        dispatchEvent: (e) => {
          dispatchedEvent = e;
          return true;
        },
        addEventListener: () => {},
        removeEventListener: () => {},
      };

      const apiModule = loadTranspiledModule(
        workerApiPath,
        defaultStubs(),
        win,
      );

      const newVer = apiModule.resetAvatarVersion();
      assert.ok(dispatchedEvent, "Must dispatch window event");
      assert.strictEqual(dispatchedEvent.type, "gigly:avatar-version-updated");
      assert.strictEqual(dispatchedEvent.detail, newVer);
    });
  });

  describe("2. Recruiter API Client: Avatar & Company Logo Independence", () => {
    test("2.1. recruiter-api.ts exports resetAvatarVersion, resetLogoVersion, getAvatarVersion, and getLogoVersion", () => {
      const apiModule = loadTranspiledModule(recruiterApiPath, defaultStubs());

      assert.strictEqual(typeof apiModule.resetAvatarVersion, "function");
      assert.strictEqual(typeof apiModule.getAvatarVersion, "function");
      assert.strictEqual(typeof apiModule.resetLogoVersion, "function");
      assert.strictEqual(typeof apiModule.getLogoVersion, "function");
      assert.strictEqual(typeof apiModule.fetchRecruiterAvatarBlob, "function");
      assert.strictEqual(
        typeof apiModule.fetchRecruiterCompanyLogoBlob,
        "function",
      );
    });

    test("2.2. resetAvatarVersion and resetLogoVersion maintain independent nonces and counters", () => {
      const apiModule = loadTranspiledModule(recruiterApiPath, defaultStubs());

      const initialAvatar = String(apiModule.getAvatarVersion());
      const initialLogo = String(apiModule.getLogoVersion());

      assert.notStrictEqual(
        initialAvatar,
        initialLogo,
        "Avatar and Logo must have independent nonces",
      );

      const nonceAvatar = initialAvatar.substring(
        0,
        initialAvatar.lastIndexOf("-"),
      );
      const nonceLogo = initialLogo.substring(0, initialLogo.lastIndexOf("-"));
      assert.notStrictEqual(nonceAvatar, nonceLogo);

      // Rotate avatar 5 times; logo version must remain unchanged
      for (let i = 0; i < 5; i++) {
        apiModule.resetAvatarVersion();
      }

      assert.strictEqual(
        String(apiModule.getLogoVersion()),
        initialLogo,
        "Rotating avatar must not mutate logo version",
      );

      // Rotate logo 3 times; avatar version must remain unchanged
      const currentAvatar = String(apiModule.getAvatarVersion());
      for (let i = 0; i < 3; i++) {
        apiModule.resetLogoVersion();
      }

      assert.strictEqual(
        String(apiModule.getAvatarVersion()),
        currentAvatar,
        "Rotating logo must not mutate avatar version",
      );
    });

    test("2.3. Independent recruiter sessions produce distinct random nonces", () => {
      const sessionA = loadTranspiledModule(recruiterApiPath, defaultStubs());
      const sessionB = loadTranspiledModule(recruiterApiPath, defaultStubs());

      assert.notStrictEqual(
        String(sessionA.getAvatarVersion()),
        String(sessionB.getAvatarVersion()),
      );
      assert.notStrictEqual(
        String(sessionA.getLogoVersion()),
        String(sessionB.getLogoVersion()),
      );
    });

    test("2.4. resetAvatarVersion and resetLogoVersion dispatch respective window events", () => {
      const events = [];
      const win = {
        dispatchEvent: (e) => {
          events.push(e);
          return true;
        },
        addEventListener: () => {},
        removeEventListener: () => {},
      };

      const apiModule = loadTranspiledModule(
        recruiterApiPath,
        defaultStubs(),
        win,
      );

      const vAvatar = apiModule.resetAvatarVersion();
      const vLogo = apiModule.resetLogoVersion();

      assert.strictEqual(events.length, 2);
      assert.strictEqual(
        events[0].type,
        "gigly:recruiter-avatar-version-updated",
      );
      assert.strictEqual(events[0].detail, vAvatar);
      assert.strictEqual(
        events[1].type,
        "gigly:recruiter-company-logo-version-updated",
      );
      assert.strictEqual(events[1].detail, vLogo);
    });
  });

  describe("3. Cryptographic Security & Strict Non-Silencing Invariant", () => {
    test("3.1. Throws an explicit error when cryptographically secure random generator is absent", () => {
      assert.throws(
        () => {
          loadTranspiledModule(
            workerApiPath,
            defaultStubs(),
            null,
            null, // No crypto provided
          );
        },
        /Cryptographically secure random number generator is unavailable/,
        "Must throw rather than silently falling back to timestamps or predictable values",
      );
    });
  });

  describe("4. AbortSignal Support & Cancellation Invariants", () => {
    test("4.1. fetchWorkerAvatarBlob forwards AbortSignal and uses session version when omitted", async () => {
      let capturedConfig = null;
      const fakeBlob = { size: 1024, type: "image/webp" };

      const mockApi = {
        get: async (url, config) => {
          capturedConfig = { url, ...config };
          return { data: fakeBlob };
        },
      };

      const apiModule = loadTranspiledModule(
        workerApiPath,
        defaultStubs(mockApi),
      );

      const controller = new AbortController();
      const currentVer = String(apiModule.getAvatarVersion());

      // Test with options object { signal }
      const res = await apiModule.fetchWorkerAvatarBlob(undefined, {
        signal: controller.signal,
      });

      assert.strictEqual(res, fakeBlob);
      assert.strictEqual(capturedConfig.url, "/worker/profile/avatar");
      assert.strictEqual(capturedConfig.responseType, "blob");
      assert.deepStrictEqual(capturedConfig.params, { v: currentVer });
      assert.strictEqual(capturedConfig.signal, controller.signal);

      // Test with bare AbortSignal as second argument
      const controller2 = new AbortController();
      await apiModule.fetchWorkerAvatarBlob(undefined, controller2.signal);
      assert.strictEqual(capturedConfig.signal, controller2.signal);

      // Test with no signal (backward compatibility)
      await apiModule.fetchWorkerAvatarBlob(undefined);
      assert.strictEqual(capturedConfig.signal, undefined);
    });

    test("4.2. Canceled / aborted requests return null without throwing", async () => {
      const canceledError = new Error("Request canceled");
      canceledError.name = "CanceledError";

      const mockApi = {
        get: async () => {
          throw canceledError;
        },
      };

      const apiModule = loadTranspiledModule(
        workerApiPath,
        defaultStubs(mockApi),
      );

      const controller = new AbortController();
      const res = await apiModule.fetchWorkerAvatarBlob(undefined, {
        signal: controller.signal,
      });

      assert.strictEqual(
        res,
        null,
        "Aborted request must return null and not throw",
      );
    });

    test("4.3. 404 returns null, while unexpected 500 errors are re-thrown", async () => {
      const notFoundError = new Error("Not Found");
      notFoundError.response = { status: 404 };

      const serverError = new Error("Internal Server Error");
      serverError.response = { status: 500 };

      let mockError = notFoundError;
      const mockApi = {
        get: async () => {
          throw mockError;
        },
      };

      const apiModule = loadTranspiledModule(
        workerApiPath,
        defaultStubs(mockApi),
      );

      // 404 should return null
      const res404 = await apiModule.fetchWorkerAvatarBlob(undefined);
      assert.strictEqual(res404, null);

      // 500 should throw
      mockError = serverError;
      await assert.rejects(async () => {
        await apiModule.fetchWorkerAvatarBlob(undefined);
      }, /Internal Server Error/);
    });

    test("4.4. fetchRecruiterAvatarBlob and fetchRecruiterCompanyLogoBlob forward signal and handle aborts cleanly", async () => {
      let capturedSignal = null;
      let mockThrow = null;
      const fakeBlob = { size: 2048, type: "image/png" };

      const mockApi = {
        get: async (_url, config) => {
          capturedSignal = config?.signal;
          if (mockThrow) throw mockThrow;
          return { data: fakeBlob };
        },
      };

      const apiModule = loadTranspiledModule(
        recruiterApiPath,
        defaultStubs(mockApi),
      );

      const controller = new AbortController();

      // Test Recruiter Avatar forward signal
      const avatarRes = await apiModule.fetchRecruiterAvatarBlob(undefined, {
        signal: controller.signal,
      });
      assert.strictEqual(avatarRes, fakeBlob);
      assert.strictEqual(capturedSignal, controller.signal);

      // Test Recruiter Company Logo forward signal
      const controller2 = new AbortController();
      const logoRes = await apiModule.fetchRecruiterCompanyLogoBlob(
        undefined,
        controller2.signal,
      );
      assert.strictEqual(logoRes, fakeBlob);
      assert.strictEqual(capturedSignal, controller2.signal);

      // Test Abort returns null for both
      const canceledErr = new Error("Canceled");
      canceledErr.name = "CanceledError";
      mockThrow = canceledErr;

      const avatarCanceled = await apiModule.fetchRecruiterAvatarBlob(
        undefined,
        controller.signal,
      );
      assert.strictEqual(avatarCanceled, null);

      const logoCanceled = await apiModule.fetchRecruiterCompanyLogoBlob(
        undefined,
        controller.signal,
      );
      assert.strictEqual(logoCanceled, null);
    });

    test("4.5. recruiter-api extractAbortSignal handles native signals, options objects, cross-realm mocks, and rejects invalid signals", () => {
      const apiModule = loadTranspiledModule(recruiterApiPath, defaultStubs());
      const { extractAbortSignal, isValidAbortSignal } = apiModule;

      assert.strictEqual(typeof extractAbortSignal, "function");
      assert.strictEqual(typeof isValidAbortSignal, "function");

      // 1. undefined / null / primitives / empty objects
      assert.strictEqual(extractAbortSignal(undefined), undefined);
      assert.strictEqual(extractAbortSignal(null), undefined);
      assert.strictEqual(extractAbortSignal({}), undefined);
      assert.strictEqual(extractAbortSignal("string"), undefined);
      assert.strictEqual(extractAbortSignal(123), undefined);
      assert.strictEqual(extractAbortSignal(true), undefined);

      // 2. Native AbortSignal
      const controller = new AbortController();
      assert.strictEqual(isValidAbortSignal(controller.signal), true);
      assert.strictEqual(
        extractAbortSignal(controller.signal),
        controller.signal,
      );

      // 3. Options object with native signal
      assert.strictEqual(
        extractAbortSignal({ signal: controller.signal }),
        controller.signal,
      );

      // 4. Cross-realm duck-typed mock signal (not an instanceof AbortSignal)
      const mockSignal = {
        aborted: false,
        addEventListener: () => {},
        removeEventListener: () => {},
      };
      assert.strictEqual(isValidAbortSignal(mockSignal), true);
      assert.strictEqual(extractAbortSignal(mockSignal), mockSignal);

      // 5. Options object with cross-realm mock signal
      assert.strictEqual(
        extractAbortSignal({ signal: mockSignal }),
        mockSignal,
      );

      // 6. Invalid candidate signals lacking required methods
      assert.strictEqual(isValidAbortSignal({ aborted: false }), false);
      assert.strictEqual(extractAbortSignal({ aborted: false }), undefined);
      assert.strictEqual(isValidAbortSignal({ aborted: true }), false);
      assert.strictEqual(extractAbortSignal({ aborted: true }), undefined);
      assert.strictEqual(
        extractAbortSignal({ aborted: false, addEventListener: () => {} }),
        undefined,
      );
      assert.strictEqual(
        extractAbortSignal({ aborted: false, removeEventListener: () => {} }),
        undefined,
      );
      assert.strictEqual(
        extractAbortSignal({
          aborted: "not-a-boolean",
          addEventListener: () => {},
          removeEventListener: () => {},
        }),
        undefined,
      );
      assert.strictEqual(
        extractAbortSignal({
          aborted: false,
          addEventListener: "not-a-function",
          removeEventListener: () => {},
        }),
        undefined,
      );
      assert.strictEqual(
        extractAbortSignal({
          aborted: false,
          addEventListener: () => {},
          removeEventListener: "not-a-function",
        }),
        undefined,
      );

      // 7. Invalid nested signals in options objects
      assert.strictEqual(
        extractAbortSignal({ signal: { aborted: false } }),
        undefined,
      );
      assert.strictEqual(
        extractAbortSignal({ signal: { aborted: true } }),
        undefined,
      );
      assert.strictEqual(extractAbortSignal({ signal: null }), undefined);
      assert.strictEqual(extractAbortSignal({ signal: undefined }), undefined);
      assert.strictEqual(
        extractAbortSignal({ signal: "invalid-signal" }),
        undefined,
      );
    });

    test("4.6. getRecruiterProfile forwards signal safely, preserves no-args call, returns null on 404, and re-throws cancellation and unexpected errors", async () => {
      let passedUrl = null;
      let passedConfig = null;
      let mockThrow = null;
      const fakeProfile = { id: "rec-1", companyName: "TechCorp" };

      const mockApi = {
        get: async (url, config) => {
          passedUrl = url;
          passedConfig = config;
          if (mockThrow) throw mockThrow;
          return { data: fakeProfile };
        },
      };

      const apiModule = loadTranspiledModule(
        recruiterApiPath,
        defaultStubs(mockApi),
      );
      const { getRecruiterProfile } = apiModule;

      // 1. No-argument invocation preserves existing API call
      passedUrl = null;
      passedConfig = "initial";
      const resDefault = await getRecruiterProfile();
      assert.strictEqual(resDefault, fakeProfile);
      assert.strictEqual(passedUrl, "/recruiter/profile");
      assert.strictEqual(
        passedConfig,
        undefined,
        "No-argument invocation must not pass a config object with undefined signal",
      );

      // 2. Direct AbortSignal is forwarded to Axios
      const controller1 = new AbortController();
      const resSignal = await getRecruiterProfile(controller1.signal);
      assert.strictEqual(resSignal, fakeProfile);
      assert.strictEqual(passedUrl, "/recruiter/profile");
      assert.strictEqual(passedConfig?.signal, controller1.signal);

      // 3. Options object with signal is forwarded to Axios
      const controller2 = new AbortController();
      const resOptions = await getRecruiterProfile({
        signal: controller2.signal,
      });
      assert.strictEqual(resOptions, fakeProfile);
      assert.strictEqual(passedConfig?.signal, controller2.signal);

      // 4. Invalid signal candidates are not forwarded to Axios
      passedConfig = "initial";
      await getRecruiterProfile({ signal: { aborted: false } });
      assert.strictEqual(
        passedConfig,
        undefined,
        "Invalid nested signal must resolve to undefined and not be passed to api.get",
      );

      passedConfig = "initial";
      await getRecruiterProfile({ aborted: false });
      assert.strictEqual(
        passedConfig,
        undefined,
        "Invalid direct candidate signal must resolve to undefined and not be passed to api.get",
      );

      // 5. 404 returns null
      const notFoundErr = new Error("Not Found");
      notFoundErr.isAxiosError = true;
      notFoundErr.response = { status: 404 };
      mockThrow = notFoundErr;

      const res404 = await getRecruiterProfile();
      assert.strictEqual(res404, null, "404 Not Found must return null");

      // 6. Cancellation is rethrown, not converted to null
      const cancelErr = new Error("Request canceled by user");
      cancelErr.name = "CanceledError";
      cancelErr.isAxiosError = true;
      cancelErr.isCancel = true;
      mockThrow = cancelErr;

      await assert.rejects(
        async () => getRecruiterProfile(controller1.signal),
        (err) => err.name === "CanceledError" || err.isCancel === true,
        "Cancellation errors must be rethrown and not converted to null",
      );

      // 7. Unexpected errors are rethrown
      const serverErr = new Error("Internal Server Error");
      serverErr.isAxiosError = true;
      serverErr.response = { status: 500 };
      mockThrow = serverErr;

      await assert.rejects(
        async () => getRecruiterProfile(),
        /Internal Server Error/,
        "Unexpected server errors must be rethrown",
      );
    });

    test("4.7. getRecruiterCompany forwards signal safely, preserves no-args call, returns null on 404, and re-throws cancellation and unexpected errors", async () => {
      let passedUrl = null;
      let passedConfig = null;
      let mockThrow = null;
      const fakeCompany = { id: "comp-1", name: "Acme Corp" };

      const mockApi = {
        get: async (url, config) => {
          passedUrl = url;
          passedConfig = config;
          if (mockThrow) throw mockThrow;
          return { data: fakeCompany };
        },
      };

      const apiModule = loadTranspiledModule(
        recruiterApiPath,
        defaultStubs(mockApi),
      );
      const { getRecruiterCompany } = apiModule;

      // 1. No-argument invocation preserves existing API call
      passedUrl = null;
      passedConfig = "initial";
      const resDefault = await getRecruiterCompany();
      assert.strictEqual(resDefault, fakeCompany);
      assert.strictEqual(passedUrl, "/recruiter/company");
      assert.strictEqual(
        passedConfig,
        undefined,
        "No-argument invocation must not pass a config object with undefined signal",
      );

      // 2. Direct AbortSignal is forwarded to Axios
      const controller1 = new AbortController();
      const resSignal = await getRecruiterCompany(controller1.signal);
      assert.strictEqual(resSignal, fakeCompany);
      assert.strictEqual(passedUrl, "/recruiter/company");
      assert.strictEqual(passedConfig?.signal, controller1.signal);

      // 3. Options object with signal is forwarded to Axios
      const controller2 = new AbortController();
      const resOptions = await getRecruiterCompany({
        signal: controller2.signal,
      });
      assert.strictEqual(resOptions, fakeCompany);
      assert.strictEqual(passedConfig?.signal, controller2.signal);

      // 4. Invalid signal candidates are not forwarded to Axios
      passedConfig = "initial";
      await getRecruiterCompany({ signal: { aborted: false } });
      assert.strictEqual(
        passedConfig,
        undefined,
        "Invalid nested signal must resolve to undefined and not be passed to api.get",
      );

      passedConfig = "initial";
      await getRecruiterCompany({ aborted: false });
      assert.strictEqual(
        passedConfig,
        undefined,
        "Invalid direct candidate signal must resolve to undefined and not be passed to api.get",
      );

      // 5. 404 returns null
      const notFoundErr = new Error("Not Found");
      notFoundErr.isAxiosError = true;
      notFoundErr.response = { status: 404 };
      mockThrow = notFoundErr;

      const res404 = await getRecruiterCompany();
      assert.strictEqual(res404, null, "404 Not Found must return null");

      // 6. Cancellation is rethrown, not converted to null
      const cancelErr = new Error("Request canceled by user");
      cancelErr.name = "CanceledError";
      cancelErr.isAxiosError = true;
      cancelErr.isCancel = true;
      mockThrow = cancelErr;

      await assert.rejects(
        async () => getRecruiterCompany(controller1.signal),
        (err) => err.name === "CanceledError" || err.isCancel === true,
        "Cancellation errors must be rethrown and not converted to null",
      );

      // 7. Unexpected errors are rethrown
      const serverErr = new Error("Internal Server Error");
      serverErr.isAxiosError = true;
      serverErr.response = { status: 500 };
      mockThrow = serverErr;

      await assert.rejects(
        async () => getRecruiterCompany(),
        /Internal Server Error/,
        "Unexpected server errors must be rethrown",
      );
    });
  });
});
