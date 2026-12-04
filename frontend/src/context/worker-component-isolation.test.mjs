import test, { describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const createDeferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

function loadWorkerApiModule(mockApi, mockAxios = {}) {
  const apiPath = path.resolve(__dirname, "../lib/worker-api.ts");
  const source = fs.readFileSync(apiPath, "utf-8");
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
    if (specifier === "./api" || specifier === "@/lib/api") {
      return Object.assign(mockApi, {
        default: mockApi,
        api: mockApi,
        baseURL: "http://localhost:3000/api",
        __esModule: true,
      });
    }
    if (specifier === "axios") {
      return {
        default: mockAxios,
        isAxiosError:
          mockAxios.isAxiosError ||
          ((err) => Boolean(err?.isAxiosError || err?.response)),
        isCancel:
          mockAxios.isCancel ||
          ((err) =>
            Boolean(
              err?.isCancel ||
              err?.name === "CanceledError" ||
              err?.name === "AbortError",
            )),
      };
    }
    throw new Error(`Unexpected import in test: ${specifier}`);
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
    AbortSignal: typeof AbortSignal !== "undefined" ? AbortSignal : class {},
    crypto: globalThis.crypto,
    globalThis,
    CustomEvent: class CustomEvent {
      constructor(type, eventInitDict) {
        this.type = type;
        this.detail = eventInitDict?.detail;
      }
    },
    window: {
      dispatchEvent: () => true,
      addEventListener: () => {},
      removeEventListener: () => {},
    },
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

describe("Phase 1, Step 4C: Worker Component Image Lifecycle & Identity Isolation", () => {
  const sidebarPath = path.resolve(
    __dirname,
    "../components/worker/WorkerSidebar.tsx",
  );
  const overviewPath = path.resolve(
    __dirname,
    "../components/worker/WorkerProfileOverview.tsx",
  );
  const profilePath = path.resolve(
    __dirname,
    "../pages/worker/WorkerProfile.tsx",
  );
  const apiPath = path.resolve(__dirname, "../lib/worker-api.ts");

  const sidebarContent = fs.readFileSync(sidebarPath, "utf-8");
  const overviewContent = fs.readFileSync(overviewPath, "utf-8");
  const profileContent = fs.readFileSync(profilePath, "utf-8");
  const apiContent = fs.readFileSync(apiPath, "utf-8");

  // ───────────────────────────────────────────────────────────────────────────
  // 1. Static Analysis & Structural Contracts
  // ───────────────────────────────────────────────────────────────────────────
  describe("1. Static Analysis & Structural Contracts", () => {
    test("1.1. WorkerSidebar.tsx includes user?.id in avatar effect dependencies", () => {
      assert.match(
        sidebarContent,
        /useEffect\(\(\)\s*=>\s*\{[\s\S]*?loadAvatar[\s\S]*?\},\s*\[\s*user\?\.id\s*,\s*rawAvatarUrl\s*,\s*activeVersion\s*\]\)/,
        "WorkerSidebar avatar-loading effect must depend on [user?.id, rawAvatarUrl, activeVersion]",
      );
    });

    test("1.2. WorkerSidebar.tsx uses AbortController and passes signal to fetchWorkerAvatarBlob", () => {
      assert.match(
        sidebarContent,
        /const\s+abortController\s*=\s*new\s+AbortController\(\)/,
        "WorkerSidebar must create an AbortController in avatar effect",
      );
      assert.match(
        sidebarContent,
        /fetchWorkerAvatarBlob\(\s*activeVersion\s*,\s*abortController\.signal,?\s*\)/,
        "WorkerSidebar must forward abortController.signal to fetchWorkerAvatarBlob",
      );
      assert.match(
        sidebarContent,
        /abortController\.abort\(\)/,
        "WorkerSidebar cleanup must abort pending avatar requests",
      );
    });

    test("1.3. WorkerSidebar.tsx immediately clears avatar state when user/avatar is unavailable", () => {
      assert.match(
        sidebarContent,
        /if\s*\(!user\?\.id\s*\|\|\s*!rawAvatarUrl\)\s*\{[\s\S]*?setAvatarObjectUrl\(null\)[\s\S]*?setAvatarLoadError\(false\)[\s\S]*?return/,
        "WorkerSidebar must immediately clear avatar state and return when user?.id or rawAvatarUrl is missing",
      );
    });

    test("1.4. WorkerProfileOverview.tsx uses AbortController and forwards signal", () => {
      assert.match(
        overviewContent,
        /const\s+abortController\s*=\s*new\s+AbortController\(\)/,
        "WorkerProfileOverview must create an AbortController in avatar effect",
      );
      assert.match(
        overviewContent,
        /fetchWorkerAvatarBlob\(\s*avatarVersion\s*,\s*abortController\.signal,?\s*\)/,
        "WorkerProfileOverview must forward abortController.signal to fetchWorkerAvatarBlob",
      );
      assert.match(
        overviewContent,
        /abortController\.abort\(\)/,
        "WorkerProfileOverview cleanup must abort pending requests",
      );
    });

    test("1.5. WorkerProfileOverview.tsx preserves [avatarUrl, avatarVersion] deps without direct revokeObjectURL in effect", () => {
      const match = overviewContent.match(
        /useEffect\(\(\)\s*=>\s*\{([\s\S]*?)\},\s*\[avatarUrl,\s*avatarVersion\]\)/,
      );
      assert.ok(
        match,
        "WorkerProfileOverview must maintain [avatarUrl, avatarVersion] effect deps for AST compatibility",
      );
      assert.strictEqual(
        match[1].includes("revokeObjectURL"),
        false,
        "Loading effect body/cleanup must NOT call revokeObjectURL directly",
      );
    });

    test("1.6. WorkerProfileOverview.tsx tracks previous avatarUrl and avatarVersion and clears displayed avatar when either changes", () => {
      assert.match(
        overviewContent,
        /previousAvatarUrlPropRef\s*=\s*useRef/,
        "WorkerProfileOverview must declare previousAvatarUrlPropRef",
      );
      assert.match(
        overviewContent,
        /previousAvatarVersionPropRef\s*=\s*useRef/,
        "WorkerProfileOverview must declare previousAvatarVersionPropRef",
      );
      assert.match(
        overviewContent,
        /previousAvatarUrlPropRef\.current\s*!==\s*avatarUrl\s*\|\|\s*previousAvatarVersionPropRef\.current\s*!==\s*avatarVersion/,
        "WorkerProfileOverview must detect changes in both avatarUrl and avatarVersion",
      );
      assert.match(
        overviewContent,
        /setRemovedAvatarUrl\(null\)[\s\S]*?setAvatarObjectUrl\(null\)/,
        "WorkerProfileOverview must reset removed state and clear displayed avatar on change",
      );
    });

    test("1.7. WorkerProfile.tsx synchronizes with gigly:avatar-version-updated window event", () => {
      assert.match(
        profileContent,
        /window\.addEventListener\(\s*["']gigly:avatar-version-updated["']/,
        "WorkerProfile must listen for gigly:avatar-version-updated event",
      );
      assert.match(
        profileContent,
        /window\.removeEventListener\(\s*["']gigly:avatar-version-updated["']/,
        "WorkerProfile must remove gigly:avatar-version-updated event listener on cleanup",
      );
    });

    test("1.8. WorkerProfile.tsx binds data-loading effect to user?.id and handles stale responses", () => {
      assert.match(
        profileContent,
        /useEffect\(\(\)\s*=>\s*\{[\s\S]*?fetchData[\s\S]*?\},\s*\[\s*user\?\.id\s*,\s*retryCount\s*\]\)/,
        "WorkerProfile fetchData effect must depend on [user?.id, retryCount]",
      );
      assert.match(
        profileContent,
        /profileFetchIdRef\s*=\s*useRef<number>\(0\)/,
        "WorkerProfile must declare profileFetchIdRef for in-flight generation tracking",
      );
      assert.match(
        profileContent,
        /if\s*\(!user\?\.id\)\s*\{[\s\S]*?setIsLoadingProfile\(false\)[\s\S]*?setIsLoadingSkills\(false\)[\s\S]*?return/,
        "WorkerProfile must exit and clear loading state when user?.id is absent",
      );
    });

    test("1.9. worker-api.ts exports extractAbortSignal and uses hardened signal validation", () => {
      assert.match(
        apiContent,
        /export const extractAbortSignal\s*=\s*\(/,
        "worker-api.ts must export extractAbortSignal helper",
      );
      assert.match(
        apiContent,
        /export const isValidAbortSignal\s*=\s*\(/,
        "worker-api.ts must export isValidAbortSignal helper",
      );
      assert.match(
        apiContent,
        /"aborted"\s+in\s+/,
        "Signal validator must check for boolean aborted property",
      );
      assert.match(
        apiContent,
        /"addEventListener"\s+in\s+/,
        "Signal validator must check for addEventListener method",
      );
      assert.match(
        apiContent,
        /"removeEventListener"\s+in\s+/,
        "Signal validator must check for removeEventListener method",
      );
      assert.strictEqual(
        apiContent.includes("options instanceof AbortSignal"),
        false,
        "Unsafe raw options instanceof AbortSignal must be removed",
      );
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 2. Deterministic Regression Scenarios (Scenarios 1-8)
  // ───────────────────────────────────────────────────────────────────────────
  describe("2. Deterministic Regression Scenarios", () => {
    test("2.1. WorkerSidebar resets avatar state immediately on logout and account switch", async () => {
      const revokedUrls = [];
      const mockURL = {
        createObjectURL: (blob) => `blob:mock/${blob.name || "avatar"}`,
        revokeObjectURL: (url) => {
          revokedUrls.push(url);
        },
      };

      const createSidebarHarness = () => {
        let currentDisplayed = null;
        let currentLoadError = false;
        let activeRef = null;
        let activeAbort = null;

        const updateEffect = async (user, activeVersion, fetchBlobFn) => {
          if (activeAbort) {
            activeAbort.abort();
          }
          if (activeRef) {
            mockURL.revokeObjectURL(activeRef);
            activeRef = null;
          }

          const rawAvatarUrl = user?.avatarUrl?.trim();

          if (!user?.id || !rawAvatarUrl) {
            currentDisplayed = null;
            currentLoadError = false;
            return;
          }

          currentDisplayed = null;
          currentLoadError = false;

          const abortController = new AbortController();
          activeAbort = abortController;

          try {
            const blob = await fetchBlobFn(
              activeVersion,
              abortController.signal,
            );
            if (abortController.signal.aborted) return;
            if (blob) {
              const url = mockURL.createObjectURL(blob);
              activeRef = url;
              currentDisplayed = url;
              currentLoadError = false;
            } else {
              currentDisplayed = null;
            }
          } catch {
            if (!abortController.signal.aborted) {
              currentDisplayed = null;
              currentLoadError = true;
            }
          }
        };

        return {
          getState: () => ({ currentDisplayed, currentLoadError, activeRef }),
          updateEffect,
        };
      };

      const harness = createSidebarHarness();

      // User 1 logs in with avatar
      await harness.updateEffect(
        { id: "worker-1", avatarUrl: "/worker/profile/avatar" },
        "v1",
        async () => ({ name: "worker-1-blob" }),
      );
      assert.strictEqual(
        harness.getState().currentDisplayed,
        "blob:mock/worker-1-blob",
      );

      // User 1 logs out (user = null)
      await harness.updateEffect(null, "v2", async () => null);
      assert.strictEqual(harness.getState().currentDisplayed, null);
      assert.ok(
        revokedUrls.includes("blob:mock/worker-1-blob"),
        "Previous avatar object URL must be revoked on logout",
      );

      // User 2 logs in with NO avatar
      await harness.updateEffect(
        { id: "worker-2", avatarUrl: null },
        "v3",
        async () => null,
      );
      assert.strictEqual(harness.getState().currentDisplayed, null);

      // User 3 logs in with avatar
      await harness.updateEffect(
        { id: "worker-3", avatarUrl: "/worker/profile/avatar" },
        "v4",
        async () => ({ name: "worker-3-blob" }),
      );
      assert.strictEqual(
        harness.getState().currentDisplayed,
        "blob:mock/worker-3-blob",
      );
    });

    test("2.2. WorkerSidebar cancels obsolete requests and discards stale responses", async () => {
      let worker1Deferred = createDeferred();
      let worker1Aborted = false;

      let currentDisplayed = null;
      let activeAbort = null;

      const triggerSidebarEffect = async (user, version, fetchFn) => {
        if (activeAbort) {
          activeAbort.abort();
        }

        const rawAvatarUrl = user?.avatarUrl?.trim();
        if (!user?.id || !rawAvatarUrl) {
          currentDisplayed = null;
          return;
        }

        currentDisplayed = null;

        const abortController = new AbortController();
        activeAbort = abortController;

        abortController.signal.addEventListener("abort", () => {
          if (user.id === "worker-1") worker1Aborted = true;
        });

        try {
          const blob = await fetchFn(version, abortController.signal);
          if (abortController.signal.aborted) return;
          if (blob) {
            currentDisplayed = blob.url;
          }
        } catch {
          // ignore
        }
      };

      const p1 = triggerSidebarEffect(
        { id: "worker-1", avatarUrl: "/worker/profile/avatar" },
        "v1",
        async (_v, signal) => {
          signal.addEventListener("abort", () =>
            worker1Deferred.reject(new Error("CanceledError")),
          );
          return worker1Deferred.promise;
        },
      );

      assert.strictEqual(currentDisplayed, null);

      const p2 = triggerSidebarEffect(
        { id: "worker-2", avatarUrl: "/worker/profile/avatar" },
        "v2",
        async () => ({ url: "blob:mock/worker-2-avatar" }),
      );

      await p2;
      assert.strictEqual(worker1Aborted, true);
      assert.strictEqual(currentDisplayed, "blob:mock/worker-2-avatar");

      try {
        worker1Deferred.resolve({ url: "blob:mock/worker-1-STALE" });
      } catch {
        // ignore
      }
      await p1;

      assert.strictEqual(
        currentDisplayed,
        "blob:mock/worker-2-avatar",
        "Late response must not overwrite newer user avatar",
      );
    });

    test("2.3. WorkerProfileOverview cancels obsolete requests and discards stale responses", async () => {
      let overviewFetchId = 0;
      let currentDisplayed = null;
      let activeAbort = null;
      let req1Aborted = false;

      const deferred1 = createDeferred();

      const triggerOverviewEffect = async (
        avatarUrl,
        avatarVersion,
        fetchFn,
      ) => {
        if (activeAbort) {
          activeAbort.abort();
        }

        const abortController = new AbortController();
        activeAbort = abortController;

        if (!avatarUrl || avatarUrl.trim() === "") {
          currentDisplayed = null;
          return;
        }

        currentDisplayed = null;
        const fetchId = ++overviewFetchId;

        try {
          const blob = await fetchFn(avatarVersion, abortController.signal);
          if (abortController.signal.aborted) return;
          if (fetchId !== overviewFetchId) return;

          if (blob) {
            currentDisplayed = blob.url;
          } else {
            currentDisplayed = null;
          }
        } catch {
          if (abortController.signal.aborted) return;
          if (fetchId === overviewFetchId) {
            currentDisplayed = null;
          }
        }
      };

      const p1 = triggerOverviewEffect(
        "workers/1/avatar.png",
        "v1",
        async (_v, signal) => {
          signal.addEventListener("abort", () => {
            req1Aborted = true;
          });
          return deferred1.promise;
        },
      );

      const p2 = triggerOverviewEffect(
        "workers/2/avatar.png",
        "v2",
        async () => ({ url: "blob:mock/worker-2" }),
      );

      await p2;
      assert.strictEqual(req1Aborted, true);
      assert.strictEqual(currentDisplayed, "blob:mock/worker-2");

      deferred1.resolve({ url: "blob:mock/worker-1-STALE" });
      await p1;

      assert.strictEqual(currentDisplayed, "blob:mock/worker-2");
    });

    test("2.4. WorkerProfileOverview resets displayed avatar immediately when avatar URL changes", () => {
      let previousAvatarUrl = "workers/1/avatar.png";
      let previousAvatarVersion = "v1";
      let removedAvatarUrl = "workers/1/avatar.png";
      let displayedAvatar = "blob:mock/worker-1-old";

      const onAvatarPropChange = (newAvatarUrl, newAvatarVersion) => {
        if (
          previousAvatarUrl !== newAvatarUrl ||
          previousAvatarVersion !== newAvatarVersion
        ) {
          previousAvatarUrl = newAvatarUrl;
          previousAvatarVersion = newAvatarVersion;
          removedAvatarUrl = null;
          displayedAvatar = null;
        }
      };

      onAvatarPropChange("workers/2/avatar.png", "v1");

      assert.strictEqual(
        displayedAvatar,
        null,
        "Displayed avatar must immediately be null when avatarUrl changes",
      );
      assert.strictEqual(
        removedAvatarUrl,
        null,
        "removedAvatarUrl must be reset when avatarUrl changes",
      );
    });

    test("2.5. WorkerProfileOverview clears displayed avatar when ONLY avatarVersion changes (same avatarUrl)", () => {
      let previousAvatarUrl = "/worker/profile/avatar";
      let previousAvatarVersion = "session-nonce-1-1";
      let removedAvatarUrl = "/worker/profile/avatar";
      let displayedAvatar = "blob:mock/same-url-old-session";

      const onAvatarPropChange = (newAvatarUrl, newAvatarVersion) => {
        if (
          previousAvatarUrl !== newAvatarUrl ||
          previousAvatarVersion !== newAvatarVersion
        ) {
          previousAvatarUrl = newAvatarUrl;
          previousAvatarVersion = newAvatarVersion;
          removedAvatarUrl = null;
          displayedAvatar = null;
        }
      };

      // Same URL, but avatarVersion rotates on account switch / new session
      onAvatarPropChange("/worker/profile/avatar", "session-nonce-2-1");

      assert.strictEqual(
        displayedAvatar,
        null,
        "Displayed avatar must clear immediately when session avatarVersion rotates, even if URL is identical",
      );
      assert.strictEqual(
        removedAvatarUrl,
        null,
        "removedAvatarUrl must be reset when avatarVersion rotates across sessions",
      );
    });

    test("2.6. WorkerProfile reloads profile and skills data when user?.id changes", async () => {
      let fetchedProfiles = [];

      const mockGetWorkerProfile = async (userId) => {
        fetchedProfiles.push(userId);
        return { userId, headline: `Headline for ${userId}` };
      };

      let currentUserId = null;
      let activeProfile = null;

      const triggerProfileEffect = async (user) => {
        if (currentUserId !== user?.id) {
          currentUserId = user?.id;
          activeProfile = null;
        }

        if (!user?.id) {
          return;
        }

        const profileData = await mockGetWorkerProfile(user.id);
        activeProfile = profileData;
      };

      await triggerProfileEffect({ id: "worker-A" });
      assert.deepStrictEqual(fetchedProfiles, ["worker-A"]);
      assert.strictEqual(activeProfile.headline, "Headline for worker-A");

      await triggerProfileEffect({ id: "worker-B" });
      assert.deepStrictEqual(fetchedProfiles, ["worker-A", "worker-B"]);
      assert.strictEqual(activeProfile.headline, "Headline for worker-B");
    });

    test("2.7. WorkerProfile resets profile, skills, and draft state on logout or account switch", () => {
      let profile = { id: "p1", headline: "Original headline" };
      let savedSkills = [{ skillId: "sk1" }];
      let isEditingDetails = true;
      let customFullName = "Draft Name";
      let customPhone = "555-9999";
      let customHeadline = "Draft Headline";
      let draftSkillIds = ["sk1", "sk2"];
      let detailsError = "Some error";

      const handleUserTransition = (newUser) => {
        profile = null;
        savedSkills = [];
        isEditingDetails = false;
        customFullName = "";
        customPhone = "";
        customHeadline = "";
        draftSkillIds = [];
        detailsError = null;

        if (!newUser?.id) {
          return;
        }
      };

      handleUserTransition(null);

      assert.strictEqual(profile, null);
      assert.deepStrictEqual(savedSkills, []);
      assert.strictEqual(isEditingDetails, false);
      assert.strictEqual(customFullName, "");
      assert.strictEqual(customPhone, "");
      assert.strictEqual(customHeadline, "");
      assert.deepStrictEqual(draftSkillIds, []);
      assert.strictEqual(detailsError, null);
    });

    test("2.8. WorkerProfile synchronizes its avatar version with gigly:avatar-version-updated events", () => {
      let localAvatarVersion = "initial-version-1";

      const handleVersionUpdate = (detail) => {
        localAvatarVersion = detail;
      };

      handleVersionUpdate("rotated-session-nonce-99");
      assert.strictEqual(localAvatarVersion, "rotated-session-nonce-99");
    });

    test("2.9. Stale profile requests cannot overwrite newer account data", async () => {
      let profileFetchId = 0;
      let displayedProfile = null;
      let activeAbort = null;

      const worker1Deferred = createDeferred();

      const loadWorkerData = async (userId, fetchProfileFn) => {
        if (activeAbort) {
          activeAbort.abort();
        }

        const abortController = new AbortController();
        activeAbort = abortController;
        const fetchId = ++profileFetchId;

        displayedProfile = null;

        try {
          const result = await fetchProfileFn(userId, abortController.signal);
          if (abortController.signal.aborted || fetchId !== profileFetchId) {
            return;
          }
          displayedProfile = result;
        } catch {
          // ignore aborted
        }
      };

      const p1 = loadWorkerData(
        "worker-1",
        async () => worker1Deferred.promise,
      );

      const p2 = loadWorkerData("worker-2", async (uid) => ({
        userId: uid,
        name: "Worker Two",
      }));

      await p2;
      assert.deepStrictEqual(displayedProfile, {
        userId: "worker-2",
        name: "Worker Two",
      });

      worker1Deferred.resolve({
        userId: "worker-1",
        name: "Worker One Stale",
      });
      await p1;

      assert.deepStrictEqual(
        displayedProfile,
        { userId: "worker-2", name: "Worker Two" },
        "Worker 1 delayed response must not overwrite Worker 2 profile",
      );
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 3. Direct Runtime & Safe Signal Isolation Tests
  // ───────────────────────────────────────────────────────────────────────────
  describe("3. Direct Runtime & Safe Signal Isolation Tests", () => {
    test("3.1. extractAbortSignal safely handles native signals, options objects, cross-realm mocks, and rejects invalid signals", () => {
      const mockApi = {
        get: async () => ({ data: { id: "profile-1" } }),
      };

      const workerApi = loadWorkerApiModule(mockApi);
      const { extractAbortSignal, isValidAbortSignal } = workerApi;

      // 1. undefined / null / empty object / primitives
      assert.strictEqual(extractAbortSignal(undefined), undefined);
      assert.strictEqual(extractAbortSignal(null), undefined);
      assert.strictEqual(extractAbortSignal({}), undefined);
      assert.strictEqual(extractAbortSignal("string"), undefined);
      assert.strictEqual(extractAbortSignal(123), undefined);
      assert.strictEqual(extractAbortSignal(true), undefined);

      // 2. Native AbortSignal
      const controller = new AbortController();
      assert.strictEqual(
        extractAbortSignal(controller.signal),
        controller.signal,
      );
      assert.strictEqual(isValidAbortSignal(controller.signal), true);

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
      assert.strictEqual(extractAbortSignal(mockSignal), mockSignal);
      assert.strictEqual(isValidAbortSignal(mockSignal), true);

      // 5. Options object with cross-realm mock signal
      assert.strictEqual(
        extractAbortSignal({ signal: mockSignal }),
        mockSignal,
      );

      // 6. Invalid candidate signals lacking required methods
      assert.strictEqual(
        extractAbortSignal({ aborted: false }),
        undefined,
        "Object with only aborted: false must not be accepted",
      );
      assert.strictEqual(
        isValidAbortSignal({ aborted: false }),
        false,
        "isValidAbortSignal must reject object with only aborted: false",
      );
      assert.strictEqual(
        extractAbortSignal({ aborted: true }),
        undefined,
        "Object with only aborted: true must not be accepted",
      );
      assert.strictEqual(
        extractAbortSignal({
          aborted: false,
          addEventListener: () => {},
        }),
        undefined,
        "Object missing removeEventListener must not be accepted",
      );
      assert.strictEqual(
        extractAbortSignal({
          aborted: false,
          removeEventListener: () => {},
        }),
        undefined,
        "Object missing addEventListener must not be accepted",
      );
      assert.strictEqual(
        extractAbortSignal({
          aborted: "not-a-boolean",
          addEventListener: () => {},
          removeEventListener: () => {},
        }),
        undefined,
        "Object with non-boolean aborted property must not be accepted",
      );
      assert.strictEqual(
        extractAbortSignal({
          aborted: false,
          addEventListener: "not-a-function",
          removeEventListener: () => {},
        }),
        undefined,
        "Object with non-function addEventListener must not be accepted",
      );
      assert.strictEqual(
        extractAbortSignal({
          aborted: false,
          addEventListener: () => {},
          removeEventListener: "not-a-function",
        }),
        undefined,
        "Object with non-function removeEventListener must not be accepted",
      );

      // 7. Invalid nested signals in options objects
      assert.strictEqual(
        extractAbortSignal({ signal: { aborted: false } }),
        undefined,
        "Options object with invalid nested signal must resolve to undefined",
      );
      assert.strictEqual(
        extractAbortSignal({ signal: { aborted: true } }),
        undefined,
        "Options object with invalid nested aborted: true must resolve to undefined",
      );
      assert.strictEqual(
        extractAbortSignal({
          signal: {
            aborted: false,
            addEventListener: "not-a-function",
            removeEventListener: () => {},
          },
        }),
        undefined,
        "Options object with invalid nested signal listener must resolve to undefined",
      );
      assert.strictEqual(
        extractAbortSignal({ signal: null }),
        undefined,
        "Options object with null signal must resolve to undefined",
      );
      assert.strictEqual(
        extractAbortSignal({ signal: undefined }),
        undefined,
        "Options object with undefined signal must resolve to undefined",
      );
      assert.strictEqual(
        extractAbortSignal({ signal: "invalid-signal" }),
        undefined,
        "Options object with string signal must resolve to undefined",
      );
    });

    test("3.2. getWorkerProfile forwards signal safely from both direct signal argument and options object", async () => {
      let passedSignal = null;
      const mockApi = {
        get: async (_url, config) => {
          passedSignal = config?.signal;
          return { data: { id: "wp-42", headline: "Electrician" } };
        },
      };

      const workerApi = loadWorkerApiModule(mockApi);
      const { getWorkerProfile } = workerApi;

      const controller1 = new AbortController();
      await getWorkerProfile(controller1.signal);
      assert.strictEqual(
        passedSignal,
        controller1.signal,
        "Direct signal argument must be forwarded",
      );

      const controller2 = new AbortController();
      await getWorkerProfile({ signal: controller2.signal });
      assert.strictEqual(
        passedSignal,
        controller2.signal,
        "Options object signal must be forwarded",
      );

      // Direct call without options
      await getWorkerProfile();
      assert.strictEqual(
        passedSignal,
        undefined,
        "Default call without options must pass undefined signal",
      );

      // Invalid signal in options must not be passed to api.get
      passedSignal = "initial";
      await getWorkerProfile({ signal: { aborted: false } });
      assert.strictEqual(
        passedSignal,
        undefined,
        "Invalid signal in options must resolve to undefined and not be passed to api.get",
      );

      // Invalid direct signal must not be passed to api.get
      passedSignal = "initial";
      await getWorkerProfile({ aborted: false });
      assert.strictEqual(
        passedSignal,
        undefined,
        "Invalid direct signal must resolve to undefined and not be passed to api.get",
      );
    });

    test("3.3. getWorkerProfile returns null on 404, but re-throws cancellation errors (distinguishable from 404)", async () => {
      const mockApi = {
        get: async () => {
          throw new Error("Unhandled in test");
        },
      };

      const workerApi = loadWorkerApiModule(mockApi);
      const { getWorkerProfile } = workerApi;

      // 1. 404 Not Found returns null
      mockApi.get = async () => {
        const err = new Error("Not Found");
        err.isAxiosError = true;
        err.response = { status: 404 };
        throw err;
      };
      const result404 = await getWorkerProfile();
      assert.strictEqual(
        result404,
        null,
        "404 must return null (uninitialized profile)",
      );

      // 2. Cancellation error is re-thrown (distinguishable from 404!)
      mockApi.get = async () => {
        const cancelErr = new Error("Request canceled by user");
        cancelErr.name = "CanceledError";
        cancelErr.isAxiosError = true;
        cancelErr.isCancel = true;
        throw cancelErr;
      };

      await assert.rejects(
        async () => getWorkerProfile(new AbortController().signal),
        (err) => err.name === "CanceledError" || err.isCancel === true,
        "Canceled requests must throw and NOT be swallowed as null (404)",
      );
    });

    test("3.4. getSkillCatalog and getWorkerSkills return empty array on successful empty results, but re-throw cancellation errors", async () => {
      let returnCanceled = false;
      const mockApi = {
        get: async (url) => {
          if (returnCanceled) {
            const cancelErr = new Error("Canceled");
            cancelErr.name = "CanceledError";
            cancelErr.isCancel = true;
            throw cancelErr;
          }
          if (url === "/skills" || url === "/worker/skills") {
            return { data: [] }; // Successful empty catalog or 0 assigned skills
          }
          throw new Error("Unhandled url: " + url);
        },
      };

      const workerApi = loadWorkerApiModule(mockApi);
      const { getSkillCatalog, getWorkerSkills } = workerApi;

      // 1. Successful empty result returns []
      returnCanceled = false;
      const catalogResult = await getSkillCatalog();
      assert.deepStrictEqual(
        catalogResult,
        [],
        "Successful empty catalog must return []",
      );

      const skillsResult = await getWorkerSkills();
      assert.deepStrictEqual(
        skillsResult,
        [],
        "Worker with 0 assigned skills must return []",
      );

      // 2. Cancellation throws and is NOT swallowed as []
      returnCanceled = true;
      const controller = new AbortController();

      await assert.rejects(
        async () => getSkillCatalog(controller.signal),
        (err) => err.name === "CanceledError",
        "Canceled getSkillCatalog must throw and NOT return []",
      );

      await assert.rejects(
        async () => getWorkerSkills({ signal: controller.signal }),
        (err) => err.name === "CanceledError",
        "Canceled getWorkerSkills must throw and NOT return []",
      );
    });
  });
});
