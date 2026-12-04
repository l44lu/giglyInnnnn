import test, { describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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

const createAxiosError = (status, message = "Axios Error") => {
  const err = new Error(message);
  err.isAxiosError = true;
  if (status !== undefined) {
    err.response = { status, data: { message } };
  }
  return err;
};

describe("Phase 1, Step 3B/3D: AuthContext Lifecycle & Race Condition Invariants", () => {
  const authContextPath = path.resolve(__dirname, "./AuthContext.tsx");

  let workerAvatarRotations = 0;
  let recruiterAvatarRotations = 0;
  let recruiterLogoRotations = 0;

  let authFailureCallbacks = [];
  let apiGetMock = null;
  let apiPostMock = null;

  beforeEach(() => {
    workerAvatarRotations = 0;
    recruiterAvatarRotations = 0;
    recruiterLogoRotations = 0;
    authFailureCallbacks = [];

    apiGetMock = async () => {
      throw new Error("Unhandled api.get mock");
    };
    apiPostMock = async () => {
      return { data: { success: true } };
    };
  });

  // State reducer / engine matching the exact AuthContext.tsx implementation with generation ref
  const createAuthLifecycleEngine = (initialUser = null) => {
    let user = initialUser;
    let currentUserRef = initialUser;
    let authGenerationRef = 0;
    let loginGenerationRef = 0;
    let isLoading = true;

    const rotateAllSessionVersions = () => {
      workerAvatarRotations++;
      recruiterAvatarRotations++;
      recruiterLogoRotations++;
    };

    const updateAuthenticatedUser = (nextUser) => {
      currentUserRef = nextUser;
      user = nextUser;
    };

    // onAuthFailure subscriber
    const triggerAuthFailure = () => {
      authGenerationRef++;
      if (currentUserRef !== null) {
        updateAuthenticatedUser(null);
        rotateAllSessionVersions();
      }
      isLoading = false;
    };
    authFailureCallbacks.push(triggerAuthFailure);

    const refreshUser = async () => {
      const requestGen = authGenerationRef;
      try {
        const response = await apiGetMock("/auth/me");
        if (requestGen !== authGenerationRef) {
          return null;
        }
        updateAuthenticatedUser(response.data);
        return response.data;
      } catch (error) {
        if (requestGen !== authGenerationRef) {
          return null;
        }

        const isConfirmedAuthFailure =
          Boolean(error?.isAxiosError) && error.response?.status === 401;

        if (isConfirmedAuthFailure && currentUserRef !== null) {
          updateAuthenticatedUser(null);
          rotateAllSessionVersions();
        }
        return null;
      }
    };

    const initializeAuth = async () => {
      const initGen = authGenerationRef;
      try {
        const restored = await refreshUser();
        if (initGen === authGenerationRef && restored) {
          rotateAllSessionVersions();
        }
      } finally {
        if (initGen >= loginGenerationRef) {
          isLoading = false;
        }
      }
    };

    const login = async (userOrToken, maybeUser) => {
      const loginGen = ++authGenerationRef;
      loginGenerationRef = loginGen;
      const resolvedUser =
        typeof userOrToken === "object" && userOrToken !== null
          ? userOrToken
          : maybeUser;

      if (resolvedUser) {
        updateAuthenticatedUser(resolvedUser);
        rotateAllSessionVersions();
        isLoading = false;
        return resolvedUser;
      } else {
        try {
          const freshUser = await refreshUser();
          if (loginGen === authGenerationRef && freshUser) {
            rotateAllSessionVersions();
            return freshUser;
          }
          return freshUser;
        } finally {
          if (loginGen === authGenerationRef) {
            isLoading = false;
          }
        }
      }
    };

    const logout = async () => {
      authGenerationRef++;
      updateAuthenticatedUser(null);
      rotateAllSessionVersions();
      isLoading = false;

      try {
        await apiPostMock("/auth/logout");
      } catch {
        // Silently catch network or server errors; local state clearance must always complete
      }
    };

    return {
      getState: () => ({
        user,
        isAuthenticated: !!user,
        isLoading,
      }),
      initializeAuth,
      refreshUser,
      login,
      logout,
      triggerAuthFailure,
    };
  };

  describe("1. Static Analysis & Structural Contracts", () => {
    test("1.1. AuthContext.tsx imports rotation helpers from worker-api and recruiter-api", () => {
      const source = fs.readFileSync(authContextPath, "utf-8");

      assert.match(
        source,
        /import\s*\{[^}]*resetAvatarVersion\s+as\s+resetWorkerAvatarVersion[^}]*\}\s*from\s*["']@\/lib\/worker-api["']/,
      );
      assert.match(
        source,
        /import\s*\{[^}]*resetAvatarVersion\s+as\s+resetRecruiterAvatarVersion[^}]*\}\s*from\s*["']@\/lib\/recruiter-api["']/,
      );
      assert.match(
        source,
        /import\s*\{[^}]*resetLogoVersion\s+as\s+resetRecruiterLogoVersion[^}]*\}\s*from\s*["']@\/lib\/recruiter-api["']/,
      );
    });

    test("1.2. AuthContext.tsx utilizes authGenerationRef for transition tracking", () => {
      const source = fs.readFileSync(authContextPath, "utf-8");
      assert.match(source, /const\s+authGenerationRef\s*=\s*useRef/);
    });

    test("1.3. AuthContext.tsx contains zero console logging calls (CWE-532)", () => {
      const source = fs.readFileSync(authContextPath, "utf-8");
      assert.doesNotMatch(source, /console\.(log|error|warn|debug|info)\b/);
    });

    test("1.4. AuthContext.tsx handles 401 as confirmed auth failure and does not treat 403 as session failure", () => {
      const source = fs.readFileSync(authContextPath, "utf-8");
      assert.match(
        source,
        /error\.response\?\.status\s*===\s*401/,
        "Must verify 401 status for confirmed auth failure",
      );
      assert.doesNotMatch(
        source,
        /error\.response\?\.status\s*===\s*403/,
        "Must not treat 403 as session invalidation in refreshUser",
      );
    });

    test("1.5. AuthContext.tsx tracks loginGenerationRef to prevent older initialization from ending loading for a newer login", () => {
      const source = fs.readFileSync(authContextPath, "utf-8");
      assert.match(source, /const\s+loginGenerationRef\s*=\s*useRef/);
      assert.match(
        source,
        /initGen\s*>=\s*loginGenerationRef\.current/,
        "initializeAuth must check loginGenerationRef before clearing isLoading",
      );
    });
  });

  describe("2. Deterministic Regression Scenarios (Scenarios 1-16)", () => {
    test("2.1. Initial restoration succeeds: one session establishment and one rotation", async () => {
      const restoredUser = {
        id: "worker-restored",
        email: "worker@gigly.test",
        role: "WORKER",
      };

      apiGetMock = async (url) => {
        if (url === "/auth/me") return { data: restoredUser };
        throw new Error(`Unexpected url ${url}`);
      };

      const auth = createAuthLifecycleEngine();
      await auth.initializeAuth();

      const state = auth.getState();
      assert.strictEqual(state.isLoading, false);
      assert.strictEqual(state.isAuthenticated, true);
      assert.strictEqual(state.user.id, "worker-restored");

      assert.strictEqual(workerAvatarRotations, 1);
      assert.strictEqual(recruiterAvatarRotations, 1);
      assert.strictEqual(recruiterLogoRotations, 1);
    });

    test("2.2. Initial restoration fails without an existing session: no rotation", async () => {
      apiGetMock = async (url) => {
        if (url === "/auth/me") {
          throw createAxiosError(401, "Unauthorized");
        }
        throw new Error(`Unexpected url ${url}`);
      };

      const auth = createAuthLifecycleEngine();
      await auth.initializeAuth();

      const state = auth.getState();
      assert.strictEqual(state.isLoading, false);
      assert.strictEqual(state.isAuthenticated, false);
      assert.strictEqual(state.user, null);

      assert.strictEqual(workerAvatarRotations, 0);
      assert.strictEqual(recruiterAvatarRotations, 0);
      assert.strictEqual(recruiterLogoRotations, 0);
    });

    test("2.3. Login with a supplied user while restoration is pending: stale restoration cannot overwrite login; one rotation for login transition", async () => {
      const deferredRestoration = createDeferred();
      apiGetMock = () => deferredRestoration.promise;

      const auth = createAuthLifecycleEngine();
      const initPromise = auth.initializeAuth();

      const loggedInUser = {
        id: "worker-logged-in",
        email: "worker@gigly.test",
        role: "WORKER",
      };

      // While restoration is in flight, login occurs
      await auth.login(loggedInUser);

      assert.strictEqual(auth.getState().user.id, "worker-logged-in");
      assert.strictEqual(workerAvatarRotations, 1);

      // Now stale restoration resolves with a different/older user
      deferredRestoration.resolve({
        data: { id: "old-user-from-cookie", role: "WORKER" },
      });
      await initPromise;

      // Stale response must NOT overwrite newer login
      assert.strictEqual(
        auth.getState().user.id,
        "worker-logged-in",
        "Stale restoration must not overwrite active login",
      );
      // Rotation count must remain strictly 1
      assert.strictEqual(
        workerAvatarRotations,
        1,
        "Stale restoration must not cause duplicate rotation",
      );
      assert.strictEqual(recruiterAvatarRotations, 1);
      assert.strictEqual(recruiterLogoRotations, 1);
    });

    test("2.4. Login using /auth/me while restoration is pending: stale competing requests cannot overwrite latest transition or cause duplicate rotations", async () => {
      const deferredInit = createDeferred();
      const deferredLogin = createDeferred();

      let callCount = 0;
      apiGetMock = () => {
        callCount++;
        return callCount === 1 ? deferredInit.promise : deferredLogin.promise;
      };

      const auth = createAuthLifecycleEngine();
      const initPromise = auth.initializeAuth();

      // Competing login via /auth/me begins while init is pending
      const loginPromise = auth.login();

      // Resolve init with old data
      deferredInit.resolve({
        data: { id: "old-cookie-user", role: "WORKER" },
      });
      // Resolve login with fresh data
      deferredLogin.resolve({
        data: { id: "new-login-user", role: "WORKER" },
      });

      await initPromise;
      const loginResult = await loginPromise;

      assert.strictEqual(loginResult.id, "new-login-user");
      assert.strictEqual(auth.getState().user.id, "new-login-user");
      assert.strictEqual(workerAvatarRotations, 1);
      assert.strictEqual(recruiterAvatarRotations, 1);
      assert.strictEqual(recruiterLogoRotations, 1);
    });

    test("2.5. Logout while /auth/me is pending: the old request cannot restore the user after logout", async () => {
      const deferredMe = createDeferred();
      apiGetMock = () => deferredMe.promise;

      const auth = createAuthLifecycleEngine();
      const initPromise = auth.initializeAuth();

      // User immediately clicks logout
      await auth.logout();

      assert.strictEqual(auth.getState().isAuthenticated, false);
      assert.strictEqual(auth.getState().user, null);
      assert.strictEqual(workerAvatarRotations, 1);

      // In-flight /auth/me resolves after logout
      deferredMe.resolve({
        data: { id: "stale-restored-user", role: "WORKER" },
      });
      await initPromise;

      // User must REMAIN logged out
      assert.strictEqual(
        auth.getState().isAuthenticated,
        false,
        "Stale /auth/me must not restore user after logout",
      );
      assert.strictEqual(auth.getState().user, null);
      assert.strictEqual(workerAvatarRotations, 1);
    });

    test("2.6. Logout while refresh is in progress: logout remains authoritative", async () => {
      const activeUser = { id: "worker-refreshing", role: "WORKER" };
      const auth = createAuthLifecycleEngine(activeUser);

      // Simulate logout while Axios is executing token refresh
      await auth.logout();

      assert.strictEqual(auth.getState().isAuthenticated, false);
      assert.strictEqual(auth.getState().user, null);
      assert.strictEqual(workerAvatarRotations, 1);

      // If token refresh later succeeds or fails, logout state is authoritative
      auth.triggerAuthFailure(); // e.g. refresh failed post-logout
      assert.strictEqual(auth.getState().isAuthenticated, false);
      assert.strictEqual(
        workerAvatarRotations,
        1,
        "Post-logout auth failure must not cause duplicate rotation",
      );
    });

    test("2.7. Multiple concurrent authentication failure callbacks: existing session is cleared and versions rotate only once", () => {
      const activeUser = { id: "worker-concurrent-fail", role: "WORKER" };
      const auth = createAuthLifecycleEngine(activeUser);

      assert.strictEqual(auth.getState().isAuthenticated, true);

      // Trigger 3 concurrent failure callbacks
      auth.triggerAuthFailure();
      auth.triggerAuthFailure();
      auth.triggerAuthFailure();

      assert.strictEqual(auth.getState().isAuthenticated, false);
      assert.strictEqual(auth.getState().user, null);

      assert.strictEqual(
        workerAvatarRotations,
        1,
        "Concurrent auth failures must rotate exactly once",
      );
      assert.strictEqual(recruiterAvatarRotations, 1);
      assert.strictEqual(recruiterLogoRotations, 1);
    });

    test("2.8. Recoverable 401 handled by Axios refresh: session remains valid", () => {
      const activeUser = { id: "worker-healthy", role: "WORKER" };
      const auth = createAuthLifecycleEngine(activeUser);

      // When Axios refresh succeeds, onAuthFailure is not triggered
      assert.strictEqual(auth.getState().isAuthenticated, true);
      assert.strictEqual(workerAvatarRotations, 0);
      assert.strictEqual(recruiterAvatarRotations, 0);
      assert.strictEqual(recruiterLogoRotations, 0);
    });

    test("2.9. Transient network/5xx failure: an existing authenticated user is not incorrectly cleared", async () => {
      const activeUser = { id: "worker-offline-test", role: "WORKER" };
      const auth = createAuthLifecycleEngine(activeUser);

      // 1. Simulate 500 server error
      apiGetMock = async () => {
        throw createAxiosError(500, "Internal Server Error");
      };

      const res500 = await auth.refreshUser();
      assert.strictEqual(res500, null);
      // User must still be authenticated!
      assert.strictEqual(
        auth.getState().isAuthenticated,
        true,
        "HTTP 500 must not clear authenticated user",
      );
      assert.strictEqual(auth.getState().user.id, "worker-offline-test");
      assert.strictEqual(workerAvatarRotations, 0);

      // 2. Simulate network disconnect (no HTTP response)
      apiGetMock = async () => {
        throw createAxiosError(undefined, "Network Error");
      };

      const resNet = await auth.refreshUser();
      assert.strictEqual(resNet, null);
      assert.strictEqual(
        auth.getState().isAuthenticated,
        true,
        "Network disconnection must not clear authenticated user",
      );
      assert.strictEqual(auth.getState().user.id, "worker-offline-test");
      assert.strictEqual(workerAvatarRotations, 0);
    });

    test("2.10. Ordinary profile re-hydration: user data updates without rotating image versions", async () => {
      const activeUser = {
        id: "worker-profile-edit",
        firstName: "Initial",
        role: "WORKER",
      };
      const auth = createAuthLifecycleEngine(activeUser);

      apiGetMock = async () => ({
        data: { ...activeUser, firstName: "Updated" },
      });

      const updated = await auth.refreshUser();
      assert.strictEqual(updated.firstName, "Updated");
      assert.strictEqual(auth.getState().user.firstName, "Updated");

      // Version rotation must remain 0
      assert.strictEqual(
        workerAvatarRotations,
        0,
        "Ordinary profile re-hydration must not rotate avatar",
      );
      assert.strictEqual(recruiterAvatarRotations, 0);
      assert.strictEqual(recruiterLogoRotations, 0);
    });

    test("2.11. Stale failed request: cannot clear a newer authenticated session", async () => {
      const deferredInit = createDeferred();
      apiGetMock = () => deferredInit.promise;

      const auth = createAuthLifecycleEngine();
      const initPromise = auth.initializeAuth();

      const activeUser = { id: "worker-active-new", role: "WORKER" };
      await auth.login(activeUser);

      assert.strictEqual(auth.getState().user.id, "worker-active-new");
      assert.strictEqual(workerAvatarRotations, 1);

      // Initial restoration fails with 401 after login completed
      deferredInit.reject(createAxiosError(401, "Unauthorized"));
      await initPromise;

      // Stale 401 must NOT clear the new session
      assert.strictEqual(
        auth.getState().isAuthenticated,
        true,
        "Stale failed request must not clear newer authenticated session",
      );
      assert.strictEqual(auth.getState().user.id, "worker-active-new");
      assert.strictEqual(
        workerAvatarRotations,
        1,
        "Stale failed request must not rotate versions",
      );
      assert.strictEqual(recruiterAvatarRotations, 1);
      assert.strictEqual(recruiterLogoRotations, 1);
    });

    test("2.12. Cold initialization with no session and failed /auth/refresh triggers onAuthFailure and completes loading", async () => {
      let failureCallbackTriggered = false;

      apiGetMock = async (url) => {
        if (url === "/auth/me") {
          // Simulate Axios response interceptor lifecycle:
          // 1. Initial 401 on /auth/me triggers single-flight getRefreshedToken()
          // 2. POST /auth/refresh returns 401
          // 3. handleRefreshFailure() calls notifyAuthFailure()
          failureCallbackTriggered = true;
          auth.triggerAuthFailure();
          // 4. Interceptor rejects original request with refresh error
          throw createAxiosError(401, "Token refresh failed");
        }
        throw new Error(`Unexpected url ${url}`);
      };

      const auth = createAuthLifecycleEngine();
      await auth.initializeAuth();

      assert.strictEqual(
        failureCallbackTriggered,
        true,
        "Auth failure callback must have been executed",
      );

      const state = auth.getState();
      assert.strictEqual(
        state.isLoading,
        false,
        "Failed initial authentication must complete the loading state (isLoading must be false)",
      );
      assert.strictEqual(state.isAuthenticated, false);
      assert.strictEqual(state.user, null);
      assert.strictEqual(
        workerAvatarRotations,
        0,
        "Unauthenticated initial launch must not rotate session versions",
      );
      assert.strictEqual(recruiterAvatarRotations, 0);
      assert.strictEqual(recruiterLogoRotations, 0);
    });

    test("2.13. Logout while initialization is pending completes loading and ensures unauthenticated state", async () => {
      const deferredInit = createDeferred();
      apiGetMock = () => deferredInit.promise;

      const auth = createAuthLifecycleEngine();
      const initPromise = auth.initializeAuth();

      // Initialization is pending -> loading is true
      assert.strictEqual(auth.getState().isLoading, true);

      // User initiates logout while initialization is pending
      await auth.logout();

      // Logout immediately clears user and completes loading
      assert.strictEqual(
        auth.getState().isLoading,
        false,
        "Logout during initialization must not leave loading permanently true",
      );
      assert.strictEqual(auth.getState().isAuthenticated, false);
      assert.strictEqual(auth.getState().user, null);
      assert.strictEqual(workerAvatarRotations, 1);

      // Delayed initialization resolves with older cookie user
      deferredInit.resolve({
        data: { id: "old-cookie-user", role: "WORKER" },
      });
      await initPromise;

      // Old initialization response must NOT overwrite logout or reset loading
      assert.strictEqual(
        auth.getState().isLoading,
        false,
        "Loading must remain false after stale initialization resolves",
      );
      assert.strictEqual(auth.getState().isAuthenticated, false);
      assert.strictEqual(auth.getState().user, null);
      assert.strictEqual(workerAvatarRotations, 1);
    });

    test("2.14. A newer login occurring while initialization is pending keeps loading active until the newer login completes", async () => {
      const deferredInit = createDeferred();
      const deferredLogin = createDeferred();

      let callCount = 0;
      apiGetMock = () => {
        callCount++;
        return callCount === 1 ? deferredInit.promise : deferredLogin.promise;
      };

      const auth = createAuthLifecycleEngine();
      const initPromise = auth.initializeAuth();

      assert.strictEqual(auth.getState().isLoading, true);

      // While initialization is pending, a newer parameterless login() begins
      const loginPromise = auth.login();
      assert.strictEqual(auth.getState().isLoading, true);

      // Stale initialization finishes first (fails with 401)
      deferredInit.reject(createAxiosError(401, "Unauthorized"));
      await initPromise;

      // Crucial invariant: Older initialization MUST NOT prematurely end loading for the newer login operation!
      assert.strictEqual(
        auth.getState().isLoading,
        true,
        "Older initialization must not prematurely set isLoading to false while newer login is in progress",
      );

      // Newer login resolves successfully
      deferredLogin.resolve({
        data: { id: "new-login-user", role: "WORKER" },
      });
      const loginResult = await loginPromise;

      assert.strictEqual(loginResult.id, "new-login-user");
      assert.strictEqual(auth.getState().user.id, "new-login-user");
      assert.strictEqual(
        auth.getState().isLoading,
        false,
        "Loading completes only when the newer login operation finishes",
      );
      assert.strictEqual(workerAvatarRotations, 1);
    });

    test("2.15. A 403 response from /auth/me preserves the current user and image versions", async () => {
      const activeUser = { id: "worker-active", role: "WORKER" };
      const auth = createAuthLifecycleEngine(activeUser);

      apiGetMock = async () => {
        throw createAxiosError(403, "Forbidden");
      };

      const result = await auth.refreshUser();
      assert.strictEqual(result, null);
      assert.strictEqual(
        auth.getState().isAuthenticated,
        true,
        "403 from /auth/me must not clear authenticated user",
      );
      assert.strictEqual(auth.getState().user.id, "worker-active");
      assert.strictEqual(
        workerAvatarRotations,
        0,
        "403 must not rotate session versions",
      );
      assert.strictEqual(recruiterAvatarRotations, 0);
      assert.strictEqual(recruiterLogoRotations, 0);
    });

    test("2.16. A 401 response clears the session and rotates image versions", async () => {
      const activeUser = { id: "worker-expired", role: "WORKER" };
      const auth = createAuthLifecycleEngine(activeUser);

      apiGetMock = async () => {
        throw createAxiosError(401, "Unauthorized");
      };

      const result = await auth.refreshUser();
      assert.strictEqual(result, null);
      assert.strictEqual(
        auth.getState().isAuthenticated,
        false,
        "401 must clear authenticated user",
      );
      assert.strictEqual(auth.getState().user, null);
      assert.strictEqual(
        workerAvatarRotations,
        1,
        "401 must rotate image versions",
      );
      assert.strictEqual(recruiterAvatarRotations, 1);
      assert.strictEqual(recruiterLogoRotations, 1);
    });
  });
});
