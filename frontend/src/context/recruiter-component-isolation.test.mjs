import test, { describe } from "node:test";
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

describe("Phase 1, Step 5B.2: RecruiterSidebar Account and Image Isolation", () => {
  const sidebarPath = path.resolve(
    __dirname,
    "../components/recruiter/RecruiterSidebar.tsx",
  );
  const sidebarContent = fs.readFileSync(sidebarPath, "utf-8");

  // ───────────────────────────────────────────────────────────────────────────
  // 1. Static Source Regex & Code Structural Contracts
  // ───────────────────────────────────────────────────────────────────────────
  describe("1. Static Source Regex & Code Structural Contracts", () => {
    test("1.1. RecruiterSidebar.tsx includes user?.id in company effect dependencies", () => {
      assert.match(
        sidebarContent,
        /useEffect\(\(\)\s*=>\s*\{[\s\S]*?loadCompany[\s\S]*?\},\s*\[\s*user\?\.id\s*,\s*propCompany\s*,\s*syncedLogoVersion\s*\]\)/,
        "RecruiterSidebar company effect must depend on [user?.id, propCompany, syncedLogoVersion]",
      );
    });

    test("1.2. RecruiterSidebar.tsx company effect uses AbortController and forwards signal to getRecruiterCompany", () => {
      assert.match(
        sidebarContent,
        /loadCompany[\s\S]*?const\s+abortController\s*=\s*new\s+AbortController\(\)/,
        "Company effect must instantiate AbortController",
      );
      assert.match(
        sidebarContent,
        /getRecruiterCompany\(\s*abortController\.signal\s*\)/,
        "Company effect must forward abortController.signal to getRecruiterCompany",
      );
      assert.match(
        sidebarContent,
        /loadCompany[\s\S]*?return\s*\(\)\s*=>\s*\{[\s\S]*?abortController\.abort\(\)/,
        "Company effect cleanup must abort pending company request",
      );
    });

    test("1.3. RecruiterSidebar.tsx company effect clears internalCompany on logout and identity change", () => {
      assert.match(
        sidebarContent,
        /if\s*\(!user\?\.id\)\s*\{[\s\S]*?setInternalCompany\(null\);[\s\S]*?return;\s*\}/,
        "Company effect must immediately clear internalCompany when user?.id is absent",
      );
      assert.match(
        sidebarContent,
        /previousCompanyUserIdRef\.current\s*!==\s*user\?\.id/,
        "Company effect must track previousCompanyUserIdRef to detect identity transitions",
      );
    });

    test("1.4. RecruiterSidebar.tsx includes user?.id and company identity in image effect dependencies", () => {
      assert.match(
        sidebarContent,
        /useEffect\(\(\)\s*=>\s*\{[\s\S]*?loadImage[\s\S]*?\},\s*\[\s*user\?\.id\s*,\s*effectiveCompany\?\.id\s*,\s*hasLinkedCompany\s*,\s*rawImageUrl\s*,\s*activeVersion,?\s*\]\)/,
        "Image effect must depend on [user?.id, effectiveCompany?.id, hasLinkedCompany, rawImageUrl, activeVersion]",
      );
    });

    test("1.5. RecruiterSidebar.tsx image effect uses AbortController and forwards signal", () => {
      assert.match(
        sidebarContent,
        /fetchRecruiterCompanyLogoBlob\(\s*activeVersion\s*,\s*abortController\.signal,?\s*\)/,
        "Image effect must forward abortController.signal to fetchRecruiterCompanyLogoBlob",
      );
      assert.match(
        sidebarContent,
        /fetchRecruiterAvatarBlob\(\s*activeVersion\s*,\s*abortController\.signal,?\s*\)/,
        "Image effect must forward abortController.signal to fetchRecruiterAvatarBlob",
      );
      assert.match(
        sidebarContent,
        /loadImage[\s\S]*?return\s*\(\)\s*=>\s*\{[\s\S]*?abortController\.abort\(\)/,
        "Image effect cleanup must abort in-flight image requests",
      );
    });

    test("1.6. RecruiterSidebar.tsx immediately clears image state when identity changes or image is missing", () => {
      assert.match(
        sidebarContent,
        /if\s*\(!user\?\.id\s*\|\|\s*!rawImageUrl\)\s*\{[\s\S]*?setImageObjectUrl\(null\)/,
        "Image effect must immediately clear imageObjectUrl when user?.id or rawImageUrl is missing",
      );
      assert.match(
        sidebarContent,
        /if\s*\(identityChanged\)\s*\{[\s\S]*?setImageObjectUrl\(null\)/,
        "Image effect must immediately clear imageObjectUrl when identity or image source changes",
      );
    });

    test("1.7. RecruiterSidebar.tsx implements deferred revocation pattern and pending URL tracking for replacements", () => {
      assert.match(
        sidebarContent,
        /pendingRevocationUrlsRef\s*=\s*useRef<Set<string>>\(new\s+Set\(\)\)/,
        "Component must instantiate pendingRevocationUrlsRef Set for tracking intermediate URLs",
      );
      assert.match(
        sidebarContent,
        /pendingRevocationUrlsRef\.current\.add\(\s*activeObjectUrlRef\.current\s*\)/,
        "Image effect must track prior active URL in pendingRevocationUrlsRef Set",
      );
      assert.match(
        sidebarContent,
        /const\s+handleImageLoad\s*=\s*\(\)\s*=>\s*\{[\s\S]*?URL\.revokeObjectURL/,
        "handleImageLoad must revoke pending object URLs after new image renders",
      );
      assert.match(
        sidebarContent,
        /const\s+handleImageError\s*=\s*\(\)\s*=>\s*\{[\s\S]*?revokeAllUrls\(\)/,
        "handleImageError must revoke active and pending object URLs upon load failure",
      );
      assert.match(
        sidebarContent,
        /onLoad=\{handleImageLoad\}/,
        "img element must attach onLoad={handleImageLoad}",
      );
      assert.match(
        sidebarContent,
        /onError=\{handleImageError\}/,
        "img element must attach onError={handleImageError}",
      );
    });

    test("1.8. RecruiterSidebar.tsx binds internalCompany and image state to authenticated user ID during render", () => {
      assert.match(
        sidebarContent,
        /internalCompanyOwnerId\s*===\s*user\.id/,
        "validInternalCompany must verify owner matches authenticated user ID",
      );
      assert.match(
        sidebarContent,
        /imageOwnerId\s*===\s*user\.id/,
        "currentImageUrl must verify owner matches authenticated user ID",
      );
      assert.match(
        sidebarContent,
        /effectiveCompany\s*=\s*!user\?\.id\s*\?\s*null/,
        "effectiveCompany must synchronously evaluate to null when user?.id is absent",
      );
    });

    test("1.9. RecruiterSidebar.tsx distinguishes propCompany reference changes from user ID changes", () => {
      assert.match(
        sidebarContent,
        /if\s*\(\s*propCompany\s*!==\s*propCompanyRecord\.prop\s*\)/,
        "propCompanyRecord update must trigger only on prop reference changes, not user identity changes",
      );
      assert.match(
        sidebarContent,
        /companyOwnerId\?:\s*string\s*\|\s*null/,
        "RecruiterSidebarProps must support optional explicit companyOwnerId",
      );
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 2. Runtime Lifecycle Simulation Scenarios
  // ───────────────────────────────────────────────────────────────────────────
  describe("2. Runtime Lifecycle Simulation Scenarios", () => {
    // Simulated component harness replicating React's render phase and rerender loop
    const createSimulatedSidebar = (initialProps = {}, initialUser = null) => {
      let user = initialUser;
      let props = { ...initialProps };

      // State variables replicating useState hooks in RecruiterSidebar
      let internalCompany = props.company !== undefined ? props.company : null;
      let internalCompanyOwnerId = user?.id ?? null;
      let propCompanyRecord = {
        prop: props.company,
        ownerId: props.companyOwnerId ?? user?.id ?? null,
      };
      let imageObjectUrl = null;
      let imageOwnerId = user?.id ?? null;

      const render = (newProps = props, newUser = user) => {
        props = { ...newProps };
        user = newUser;

        let renderCount = 0;
        const MAX_RENDERS = 25; // React's loop safeguard

        while (renderCount < MAX_RENDERS) {
          renderCount++;
          let stateUpdatedDuringRender = false;

          // Render-phase state adjustment:
          // Track propCompany changes without transferring ownership on user change alone
          if (props.company !== propCompanyRecord.prop) {
            propCompanyRecord = {
              prop: props.company,
              ownerId: props.companyOwnerId ?? user?.id ?? null,
            };
            stateUpdatedDuringRender = true;
          }

          // If setState was called during render, React immediately retries render with updated state
          if (stateUpdatedDuringRender) {
            continue;
          }

          // Synchronous render derivations:
          const validPropCompany = (() => {
            if (!user?.id) {
              return null;
            }
            if (props.company === undefined) {
              return undefined;
            }
            const effectivePropOwnerId =
              props.companyOwnerId !== undefined
                ? props.companyOwnerId
                : propCompanyRecord.ownerId;
            if (props.company !== null && effectivePropOwnerId !== user.id) {
              return null;
            }
            return props.company;
          })();

          const validInternalCompany =
            user?.id && internalCompanyOwnerId === user.id
              ? internalCompany
              : null;

          const effectiveCompany = !user?.id
            ? null
            : validPropCompany !== undefined
              ? validPropCompany
              : validInternalCompany;

          const hasLinkedCompany = Boolean(
            effectiveCompany && (effectiveCompany.id || effectiveCompany.name),
          );

          const rawImageUrl = hasLinkedCompany
            ? effectiveCompany?.logoUrl?.trim()
            : user?.avatarUrl?.trim();

          const currentImageUrl =
            user?.id && imageOwnerId === user.id && rawImageUrl
              ? imageObjectUrl
              : null;

          return {
            effectiveCompany,
            hasLinkedCompany,
            currentImageUrl,
            recordedPropOwnerId: propCompanyRecord.ownerId,
            renderCount,
          };
        }

        throw new Error("Too many re-renders in simulation");
      };

      return {
        render,
        setInternalCompany: (comp, ownerId) => {
          internalCompany = comp;
          internalCompanyOwnerId = ownerId;
        },
        setImage: (url, ownerId) => {
          imageObjectUrl = url;
          imageOwnerId = ownerId;
        },
        getPropCompanyRecord: () => ({ ...propCompanyRecord }),
      };
    };

    test("2.1. Render-time identity guard immediately suppresses internal company and image data on logout without waiting for effects", () => {
      const sidebar = createSimulatedSidebar(
        { company: undefined },
        { id: "rec-1", firstName: "Alice" },
      );
      sidebar.setInternalCompany(
        { id: "comp-1", name: "Corp A", logoUrl: "/logo-a.png" },
        "rec-1",
      );
      sidebar.setImage("blob:mock/logo-a-blob", "rec-1");

      // 1. Authenticated render
      const authRender = sidebar.render();
      assert.strictEqual(authRender.effectiveCompany?.name, "Corp A");
      assert.strictEqual(authRender.currentImageUrl, "blob:mock/logo-a-blob");

      // 2. User logs out: user becomes null
      // Synchronous render check BEFORE any effect executes:
      const logoutRender = sidebar.render({ company: undefined }, null);

      assert.strictEqual(
        logoutRender.effectiveCompany,
        null,
        "effectiveCompany MUST be synchronously null during render upon logout",
      );
      assert.strictEqual(
        logoutRender.currentImageUrl,
        null,
        "currentImageUrl MUST be synchronously null during render upon logout",
      );
    });

    test("2.2. Switching recruiter identities immediately suppresses previous company and image data during render", () => {
      const sidebar = createSimulatedSidebar(
        { company: undefined },
        { id: "rec-1", firstName: "Alice" },
      );
      sidebar.setInternalCompany(
        { id: "comp-1", name: "Alpha Inc", logoUrl: "/alpha.png" },
        "rec-1",
      );
      sidebar.setImage("blob:mock/alpha-blob", "rec-1");

      // User switches to Bob (rec-2) who has his own avatar but no company
      // Synchronous render for Bob BEFORE effects execute (internal state still holds Alice's data):
      const bobInitialRender = sidebar.render(
        { company: undefined },
        { id: "rec-2", firstName: "Bob", avatarUrl: "/bob.png" },
      );

      assert.strictEqual(
        bobInitialRender.effectiveCompany,
        null,
        "Alice's company must NOT be rendered for Bob even for a single render",
      );
      assert.strictEqual(
        bobInitialRender.currentImageUrl,
        null,
        "Alice's image must NOT be rendered for Bob even for a single render",
      );
    });

    test("2.3. Simulated React rerender loop: Account switch A -> B with unchanged propCompany reference remains rejected across rerenders", () => {
      const companyA = { id: "comp-A", name: "Company A", logoUrl: "/a.png" };
      const companyB = { id: "comp-B", name: "Company B", logoUrl: "/b.png" };
      const companyB_v2 = {
        id: "comp-B",
        name: "Company B Updated",
        logoUrl: "/b2.png",
      };

      const sidebar = createSimulatedSidebar(
        { company: companyA },
        { id: "rec-A" },
      );

      // 1. Initial render for User A: companyA is accepted
      const r1 = sidebar.render({ company: companyA }, { id: "rec-A" });
      assert.strictEqual(r1.effectiveCompany?.name, "Company A");
      assert.strictEqual(r1.recordedPropOwnerId, "rec-A");

      // 2. Account switches to User B, but parent temporarily re-renders with the SAME companyA object
      const r2 = sidebar.render({ company: companyA }, { id: "rec-B" });
      assert.strictEqual(
        r2.effectiveCompany,
        null,
        "Stale companyA prop MUST be rejected during render for rec-B",
      );
      assert.strictEqual(
        r2.recordedPropOwnerId,
        "rec-A",
        "Ownership of companyA must NOT be transferred to rec-B merely because user changed",
      );

      // 3. Subsequent React render pass while parent still hasn't updated its state
      const r2_repeat = sidebar.render({ company: companyA }, { id: "rec-B" });
      assert.strictEqual(
        r2_repeat.effectiveCompany,
        null,
        "companyA must remain rejected on subsequent renders for rec-B",
      );
      assert.strictEqual(
        r2_repeat.recordedPropOwnerId,
        "rec-A",
        "Ownership must persist as rec-A and not leak to rec-B",
      );

      // 4. Parent updates and passes genuinely updated companyB for User B
      const r3 = sidebar.render({ company: companyB }, { id: "rec-B" });
      assert.strictEqual(
        r3.effectiveCompany?.name,
        "Company B",
        "Genuinely updated companyB for rec-B must be accepted",
      );
      assert.strictEqual(
        r3.recordedPropOwnerId,
        "rec-B",
        "Ownership must be recorded as rec-B when a new prop reference arrives",
      );

      // 5. Same user B receives an updated company (companyB_v2)
      const r4 = sidebar.render({ company: companyB_v2 }, { id: "rec-B" });
      assert.strictEqual(
        r4.effectiveCompany?.name,
        "Company B Updated",
        "Same-user company prop update must be accepted",
      );
      assert.strictEqual(r4.recordedPropOwnerId, "rec-B");

      // 6. User B logs out: effectiveCompany becomes synchronously null during render
      const r5 = sidebar.render({ company: companyB_v2 }, null);
      assert.strictEqual(
        r5.effectiveCompany,
        null,
        "effectiveCompany must be null upon logout",
      );
    });

    test("2.4. Explicit companyOwnerId prop: strictly associates company prop with owning recruiter ID", () => {
      const companyA = { id: "comp-A", name: "Company A" };

      const sidebar = createSimulatedSidebar(
        { company: companyA, companyOwnerId: "rec-A" },
        { id: "rec-A" },
      );

      const r1 = sidebar.render(
        { company: companyA, companyOwnerId: "rec-A" },
        { id: "rec-A" },
      );
      assert.strictEqual(r1.effectiveCompany?.name, "Company A");

      // User B renders with companyA having explicit owner rec-A
      const r2 = sidebar.render(
        { company: companyA, companyOwnerId: "rec-A" },
        { id: "rec-B" },
      );
      assert.strictEqual(
        r2.effectiveCompany,
        null,
        "Explicitly owned companyA must be rejected for rec-B",
      );
    });

    test("2.5. Stale company requests for an earlier session do not overwrite newer session or unauthenticated state", async () => {
      let activeAbort = null;
      let rec1Aborted = false;
      let currentCompany = null;
      let currentUserId = null;

      const triggerLoadCompany = async (user, fetchFn) => {
        if (activeAbort) {
          activeAbort.abort();
        }
        const abortController = new AbortController();
        activeAbort = abortController;
        abortController.signal.addEventListener("abort", () => {
          if (user?.id === "rec-1") rec1Aborted = true;
        });

        currentUserId = user?.id;
        currentCompany = null;

        if (!user?.id) return;

        try {
          const data = await fetchFn(abortController.signal);
          if (abortController.signal.aborted) return;
          if (currentUserId !== user.id) return;
          currentCompany = data;
        } catch {
          // ignore
        }
      };

      const deferred1 = createDeferred();

      // Recruiter 1 initiates company request that lags
      const p1 = triggerLoadCompany({ id: "rec-1" }, async (signal) => {
        signal.addEventListener("abort", () =>
          deferred1.reject(new Error("CanceledError")),
        );
        return deferred1.promise;
      });

      assert.strictEqual(currentCompany, null);

      // Recruiter 2 logs in immediately
      const p2 = triggerLoadCompany({ id: "rec-2" }, async () => ({
        id: "comp-2",
        name: "Beta LLC",
      }));
      await p2;

      assert.strictEqual(
        rec1Aborted,
        true,
        "Recruiter 1 request must be aborted",
      );
      assert.strictEqual(
        currentCompany.name,
        "Beta LLC",
        "Recruiter 2 company must be displayed",
      );

      // Late resolution from recruiter 1 finishes
      try {
        deferred1.resolve({ id: "comp-1-STALE", name: "STALE Alpha" });
      } catch {
        // ignore
      }
      await p1;

      assert.strictEqual(
        currentCompany.name,
        "Beta LLC",
        "Late recruiter 1 company must NOT overwrite recruiter 2",
      );
    });

    test("2.6. Stale image requests for an earlier session do not overwrite newer session image", async () => {
      let activeAbort = null;
      let rec1Aborted = false;
      let currentDisplayed = null;

      const triggerLoadImage = async (user, fetchFn) => {
        if (activeAbort) {
          activeAbort.abort();
        }
        const abortController = new AbortController();
        activeAbort = abortController;
        abortController.signal.addEventListener("abort", () => {
          if (user?.id === "rec-1") rec1Aborted = true;
        });

        currentDisplayed = null;
        if (!user?.id) return;

        try {
          const blob = await fetchFn(abortController.signal);
          if (abortController.signal.aborted) return;
          if (blob) {
            currentDisplayed = blob.url;
          }
        } catch {
          // ignore
        }
      };

      const deferred1 = createDeferred();

      // Recruiter 1 initiates slow image request
      const p1 = triggerLoadImage({ id: "rec-1" }, async (signal) => {
        signal.addEventListener("abort", () =>
          deferred1.reject(new Error("CanceledError")),
        );
        return deferred1.promise;
      });

      assert.strictEqual(currentDisplayed, null);

      // Recruiter 2 logs in and fetches immediately
      const p2 = triggerLoadImage({ id: "rec-2" }, async () => ({
        url: "blob:mock/rec-2-logo",
      }));
      await p2;

      assert.strictEqual(rec1Aborted, true);
      assert.strictEqual(currentDisplayed, "blob:mock/rec-2-logo");

      try {
        deferred1.resolve({ url: "blob:mock/rec-1-STALE" });
      } catch {
        // ignore
      }
      await p1;

      assert.strictEqual(
        currentDisplayed,
        "blob:mock/rec-2-logo",
        "Stale rec-1 image must NOT overwrite rec-2",
      );
    });

    test("2.7. Failed image cleanup in handleImageError releases active and pending object URLs and resets state", () => {
      const revokedUrls = [];
      const mockURL = {
        revokeObjectURL: (url) => {
          revokedUrls.push(url);
        },
      };

      let activeObjectUrl = "blob:mock/corrupt-logo";
      let previousObjectUrl = "blob:mock/old-logo";
      const pendingRevocationUrls = new Set(["blob:mock/old-logo"]);
      let imageObjectUrl = "blob:mock/corrupt-logo";
      let imageLoadError = false;

      const revokeAllUrls = () => {
        const activeUrl = activeObjectUrl;
        activeObjectUrl = null;
        if (previousObjectUrl) {
          pendingRevocationUrls.add(previousObjectUrl);
          previousObjectUrl = null;
        }
        if (activeUrl) {
          pendingRevocationUrls.delete(activeUrl);
          mockURL.revokeObjectURL(activeUrl);
        }
        pendingRevocationUrls.forEach((url) => {
          mockURL.revokeObjectURL(url);
        });
        pendingRevocationUrls.clear();
      };

      const handleImageError = () => {
        imageLoadError = true;
        imageObjectUrl = null;
        revokeAllUrls();
      };

      // Error event fires
      handleImageError();

      assert.strictEqual(imageLoadError, true);
      assert.strictEqual(imageObjectUrl, null);
      assert.strictEqual(activeObjectUrl, null);
      assert.strictEqual(previousObjectUrl, null);
      assert.strictEqual(pendingRevocationUrls.size, 0);

      assert.deepStrictEqual(revokedUrls, [
        "blob:mock/corrupt-logo",
        "blob:mock/old-logo",
      ]);
    });

    test("2.8. Multiple successive image replacements before onLoad do not leak intermediate URLs", () => {
      const revokedUrls = [];
      const mockURL = {
        revokeObjectURL: (url) => {
          revokedUrls.push(url);
        },
      };

      let activeObjectUrl = "blob:mock/v1";
      let previousObjectUrl = null;
      const pendingRevocationUrls = new Set();
      let displayedUrl = "blob:mock/v1";

      const onNewBlobFetched = (newUrl) => {
        if (activeObjectUrl && activeObjectUrl !== newUrl) {
          pendingRevocationUrls.add(activeObjectUrl);
          previousObjectUrl = activeObjectUrl;
        }
        activeObjectUrl = newUrl;
        displayedUrl = newUrl;
      };

      const handleImageLoad = () => {
        if (activeObjectUrl) {
          pendingRevocationUrls.delete(activeObjectUrl);
        }
        if (previousObjectUrl) {
          pendingRevocationUrls.add(previousObjectUrl);
          previousObjectUrl = null;
        }
        pendingRevocationUrls.forEach((url) => {
          mockURL.revokeObjectURL(url);
        });
        pendingRevocationUrls.clear();
      };

      // 1. Initial image v1 is displayed
      assert.strictEqual(displayedUrl, "blob:mock/v1");
      assert.strictEqual(revokedUrls.length, 0);

      // 2. v2 finishes fetching -> v1 queued
      onNewBlobFetched("blob:mock/v2");
      assert.strictEqual(displayedUrl, "blob:mock/v2");
      assert.ok(pendingRevocationUrls.has("blob:mock/v1"));
      assert.strictEqual(revokedUrls.length, 0);

      // 3. BEFORE v2 fires onLoad, v3 finishes fetching -> v2 queued
      onNewBlobFetched("blob:mock/v3");
      assert.strictEqual(displayedUrl, "blob:mock/v3");
      assert.ok(pendingRevocationUrls.has("blob:mock/v1"));
      assert.ok(pendingRevocationUrls.has("blob:mock/v2"));
      assert.strictEqual(revokedUrls.length, 0);

      // 4. BEFORE v3 fires onLoad, v4 finishes fetching -> v3 queued
      onNewBlobFetched("blob:mock/v4");
      assert.strictEqual(displayedUrl, "blob:mock/v4");
      assert.strictEqual(pendingRevocationUrls.size, 3);
      assert.strictEqual(revokedUrls.length, 0);

      // 5. v4 renders and fires onLoad
      handleImageLoad();

      assert.strictEqual(activeObjectUrl, "blob:mock/v4");
      assert.strictEqual(previousObjectUrl, null);
      assert.strictEqual(pendingRevocationUrls.size, 0);
      assert.deepStrictEqual(revokedUrls, [
        "blob:mock/v1",
        "blob:mock/v2",
        "blob:mock/v3",
      ]);
    });

    test("2.9. Successive image replacements followed by error releases all pending and failed URLs without leak", () => {
      const revokedUrls = [];
      const mockURL = {
        revokeObjectURL: (url) => {
          revokedUrls.push(url);
        },
      };

      let activeObjectUrl = "blob:mock/v1";
      let previousObjectUrl = null;
      const pendingRevocationUrls = new Set();
      let displayedUrl = "blob:mock/v1";

      const onNewBlobFetched = (newUrl) => {
        if (activeObjectUrl && activeObjectUrl !== newUrl) {
          pendingRevocationUrls.add(activeObjectUrl);
          previousObjectUrl = activeObjectUrl;
        }
        activeObjectUrl = newUrl;
        displayedUrl = newUrl;
      };

      const revokeAllUrls = () => {
        const activeUrl = activeObjectUrl;
        activeObjectUrl = null;
        if (previousObjectUrl) {
          pendingRevocationUrls.add(previousObjectUrl);
          previousObjectUrl = null;
        }
        if (activeUrl) {
          pendingRevocationUrls.delete(activeUrl);
          mockURL.revokeObjectURL(activeUrl);
        }
        pendingRevocationUrls.forEach((url) => {
          mockURL.revokeObjectURL(url);
        });
        pendingRevocationUrls.clear();
      };

      const handleImageError = () => {
        displayedUrl = null;
        revokeAllUrls();
      };

      // v2 arrives, then v3 arrives
      onNewBlobFetched("blob:mock/v2");
      onNewBlobFetched("blob:mock/v3");

      // v3 errors out
      handleImageError();

      assert.strictEqual(displayedUrl, null);
      assert.strictEqual(activeObjectUrl, null);
      assert.strictEqual(pendingRevocationUrls.size, 0);
      assert.deepStrictEqual(revokedUrls, [
        "blob:mock/v3",
        "blob:mock/v1",
        "blob:mock/v2",
      ]);
    });

    test("2.10. Image version update within the same session preserves displayed image until new blob renders (deferred revocation)", () => {
      const revoked = [];
      let activeUrl = "blob:mock/v1-logo";
      let previousUrl = null;
      const pending = new Set();
      let displayedUrl = "blob:mock/v1-logo";

      const onNewBlobFetched = (newBlobName) => {
        const newUrl = `blob:mock/${newBlobName}`;
        if (activeUrl && activeUrl !== newUrl) {
          pending.add(activeUrl);
          previousUrl = activeUrl;
        }
        activeUrl = newUrl;
        displayedUrl = newUrl;
      };

      const onImageLoad = () => {
        if (activeUrl) {
          pending.delete(activeUrl);
        }
        if (previousUrl) {
          pending.add(previousUrl);
          previousUrl = null;
        }
        pending.forEach((u) => revoked.push(u));
        pending.clear();
      };

      // 1. Initially displaying v1-logo
      assert.strictEqual(displayedUrl, "blob:mock/v1-logo");
      assert.strictEqual(revoked.length, 0);

      // 2. New version arrives: v2-logo fetched
      onNewBlobFetched("v2-logo");
      assert.strictEqual(displayedUrl, "blob:mock/v2-logo");
      assert.strictEqual(previousUrl, "blob:mock/v1-logo");
      assert.strictEqual(
        revoked.length,
        0,
        "Previous URL must NOT be revoked prematurely before render load",
      );

      // 3. New image renders and triggers onLoad
      onImageLoad();
      assert.strictEqual(previousUrl, null);
      assert.deepStrictEqual(
        revoked,
        ["blob:mock/v1-logo"],
        "Previous URL must be revoked after load",
      );
    });

    test("2.11. Unmount safely revokes active and all pending object URLs exactly once without double revocation", () => {
      const revoked = [];
      let activeUrl = "blob:mock/active-url";
      let previousUrl = "blob:mock/previous-url";
      const pendingUrls = new Set([
        "blob:mock/pending-1",
        "blob:mock/pending-2",
      ]);

      const unmountCleanup = () => {
        const active = activeUrl;
        activeUrl = null;
        if (previousUrl) {
          pendingUrls.add(previousUrl);
          previousUrl = null;
        }
        if (active) {
          pendingUrls.delete(active);
          revoked.push(active);
        }
        pendingUrls.forEach((u) => revoked.push(u));
        pendingUrls.clear();
      };

      unmountCleanup();
      assert.deepStrictEqual(revoked, [
        "blob:mock/active-url",
        "blob:mock/pending-1",
        "blob:mock/pending-2",
        "blob:mock/previous-url",
      ]);

      // Second cleanup invocation (idempotency check)
      unmountCleanup();
      assert.strictEqual(
        revoked.length,
        4,
        "Must not double-revoke already released URLs",
      );
    });
  });
});
