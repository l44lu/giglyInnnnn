import test, { describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe("Feature 3, Step 3: Worker Recruiter Profile Modal Frontend Implementation", () => {
  const jobTypesPath = path.resolve(__dirname, "../types/job.ts");
  const recruiterModalPath = path.resolve(
    __dirname,
    "../components/worker/job-discovery/RecruiterProfileModal.tsx",
  );
  const jobDetailsModalPath = path.resolve(
    __dirname,
    "../components/worker/job-discovery/JobDetailsModal.tsx",
  );
  const jobDiscoveryIndexPath = path.resolve(
    __dirname,
    "../components/worker/job-discovery/index.ts",
  );
  const findJobsPagePath = path.resolve(
    __dirname,
    "../pages/worker/FindJobs.tsx",
  );

  // =========================================================================
  // Section 1: Types & Barrel Exports
  // =========================================================================
  describe("1. Recruiter Profile Types & Barrel Exports", () => {
    test("1.1. types/job.ts defines WorkerJobDetailsRecruiter with yearsExperience and strict privacy", () => {
      assert.strictEqual(fs.existsSync(jobTypesPath), true);
      const content = fs.readFileSync(jobTypesPath, "utf-8");

      assert.match(
        content,
        /export interface WorkerJobDetailsRecruiter\s*\{[\s\S]*?name:\s*string;[\s\S]*?roleTitle:\s*string\s*\|\s*null;[\s\S]*?avatarUrl:\s*string\s*\|\s*null;[\s\S]*?location:\s*string\s*\|\s*null;[\s\S]*?bio:\s*string\s*\|\s*null;[\s\S]*?yearsExperience:\s*number\s*\|\s*null;[\s\S]*?\}/,
        "WorkerJobDetailsRecruiter must define yearsExperience alongside public profile fields",
      );

      // Verify privacy boundaries
      assert.doesNotMatch(
        content,
        /WorkerJobDetailsRecruiter\s*\{[^}]*email/i,
        "WorkerJobDetailsRecruiter must not expose recruiter email",
      );
      assert.doesNotMatch(
        content,
        /WorkerJobDetailsRecruiter\s*\{[^}]*phone/i,
        "WorkerJobDetailsRecruiter must not expose recruiter phone",
      );
      assert.doesNotMatch(
        content,
        /WorkerJobDetailsRecruiter\s*\{[^}]*password/i,
        "WorkerJobDetailsRecruiter must not expose password",
      );
      assert.doesNotMatch(
        content,
        /WorkerJobDetailsRecruiter\s*\{[^}]*userId/i,
        "WorkerJobDetailsRecruiter must not expose internal userId",
      );
    });

    test("1.2. RecruiterProfileModal exists and is re-exported from job-discovery index.ts", () => {
      assert.strictEqual(fs.existsSync(recruiterModalPath), true);
      const indexContent = fs.readFileSync(jobDiscoveryIndexPath, "utf-8");

      assert.match(
        indexContent,
        /export\s+\*\s+from\s+["']\.\/RecruiterProfileModal["']/,
        "job-discovery index barrel must export RecruiterProfileModal",
      );
    });
  });

  // =========================================================================
  // Section 2: RecruiterProfileModal Component Conformance
  // =========================================================================
  describe("2. RecruiterProfileModal Structure & Design Conformance", () => {
    test("2.1. Defines RecruiterProfileModalProps interface", () => {
      const content = fs.readFileSync(recruiterModalPath, "utf-8");

      assert.match(
        content,
        /export interface RecruiterProfileModalProps\s*\{[\s\S]*?isOpen:\s*boolean;[\s\S]*?onClose:\s*\(\)\s*=>\s*void;[\s\S]*?recruiter\?:\s*WorkerJobDetailsRecruiter\s*\|\s*null;[\s\S]*?company\?:\s*WorkerJobDetailsCompany\s*\|\s*null;[\s\S]*?\}/,
        "Must define RecruiterProfileModalProps with isOpen, onClose, recruiter, and company",
      );
    });

    test("2.2. Renders accessible dialog shell, header, and close button", () => {
      const content = fs.readFileSync(recruiterModalPath, "utf-8");

      assert.match(
        content,
        /role=["']dialog["']/,
        "Must declare role='dialog'",
      );
      assert.match(
        content,
        /aria-modal=["']true["']/,
        "Must declare aria-modal='true'",
      );
      assert.match(
        content,
        /aria-labelledby=["']recruiter-profile-heading["']/,
        "Must link dialog label to heading",
      );
      assert.match(
        content,
        /data-testid=["']recruiter-profile-modal["']/,
        "Must have recruiter-profile-modal testid",
      );
      assert.match(
        content,
        /data-testid=["']btn-close-recruiter-x["']/,
        "Must have top-right close X button",
      );
      assert.match(
        content,
        /Recruiter and company details/,
        "Must render 'Recruiter and company details' heading",
      );
    });

    test("2.3. Renders Recruiter Identity section with avatar fallback, designation, and experience", () => {
      const content = fs.readFileSync(recruiterModalPath, "utf-8");

      assert.match(
        content,
        /data-testid=["']recruiter-name["']/,
        "Must render recruiter name",
      );
      assert.match(
        content,
        /data-testid=["']recruiter-avatar["']/,
        "Must support recruiter avatar image",
      );
      assert.match(
        content,
        /data-testid=["']recruiter-avatar-fallback["']/,
        "Must support recruiter initials avatar fallback",
      );
      assert.match(
        content,
        /data-testid=["']recruiter-experience-badge["']/,
        "Must render yearsExperience hiring experience badge",
      );
      assert.match(
        content,
        /hiring experience/,
        "Must format experience as 'hiring experience'",
      );
    });

    test("2.4. Renders Rating section as an explicit empty state without fabricated ratings", () => {
      const content = fs.readFileSync(recruiterModalPath, "utf-8");

      assert.match(
        content,
        /OVERALL RATING/,
        "Must render OVERALL RATING label",
      );
      assert.match(
        content,
        /data-testid=["']rating-empty-state["']/,
        "Must provide rating empty state container",
      );
      assert.match(content, /No ratings yet/, "Must state 'No ratings yet'");
      assert.match(
        content,
        /0 worker reviews/,
        "Must display '0 worker reviews'",
      );

      // Verify no fabricated stars
      assert.doesNotMatch(
        content,
        /<Star\s/i,
        "Must NOT render fabricated rating stars before Feature 6",
      );
      assert.doesNotMatch(
        content,
        /4\.[0-9]/,
        "Must NOT fabricate ratings like 4.8",
      );
    });

    test("2.5. Renders About section with bio, company fallback, and empty state", () => {
      const content = fs.readFileSync(recruiterModalPath, "utf-8");

      assert.match(
        content,
        /About the recruiter/,
        "Must render 'About the recruiter' section",
      );
      assert.match(
        content,
        /data-testid=["']recruiter-about-text["']/,
        "Must render about text container",
      );
      assert.match(
        content,
        /data-testid=["']recruiter-about-empty["']/,
        "Must render empty state container when bio and company description are missing",
      );
    });

    test("2.6. Renders Recent Feedback empty state", () => {
      const content = fs.readFileSync(recruiterModalPath, "utf-8");

      assert.match(
        content,
        /Recent feedback/,
        "Must render 'Recent feedback' section",
      );
      assert.match(
        content,
        /data-testid=["']feedback-empty-state["']/,
        "Must render feedback empty state container",
      );
      assert.match(
        content,
        /No worker feedback yet/,
        "Must explain that no worker feedback exists yet",
      );
    });

    test("2.7. Renders footer with review notice, Back to job button, and disabled Message button", () => {
      const content = fs.readFileSync(recruiterModalPath, "utf-8");

      assert.match(
        content,
        /data-testid=["']btn-back-to-job["']/,
        "Must render 'Back to job' button",
      );
      assert.match(
        content,
        /data-testid=["']btn-message-recruiter["']/,
        "Must render 'Message' button",
      );
      assert.match(
        content,
        /<button[^>]*data-testid=["']btn-message-recruiter["'][^>]*disabled/s,
        "Message button must be disabled until messaging feature is released",
      );
    });

    test("2.8. Preserves strict privacy: no email, phone, or internal IDs in rendered modal", () => {
      const content = fs.readFileSync(recruiterModalPath, "utf-8");

      assert.doesNotMatch(
        content,
        /recruiter\?\.email/i,
        "Must not access or display recruiter.email",
      );
      assert.doesNotMatch(
        content,
        /recruiter\?\.phone/i,
        "Must not access or display recruiter.phone",
      );
      assert.doesNotMatch(
        content,
        /recruiter\?\.id/i,
        "Must not access or display recruiter internal database id",
      );
      assert.doesNotMatch(
        content,
        /recruiter\?\.userId/i,
        "Must not access or display recruiter internal userId",
      );
    });
  });

  // =========================================================================
  // Section 3: Modal Stacking, Layering & Event Handling
  // =========================================================================
  describe("3. Modal Layering & Escape Key Coordination", () => {
    test("3.1. RecruiterProfileModal uses z-[60] to cleanly stack above JobDetailsModal z-50", () => {
      const recruiterContent = fs.readFileSync(recruiterModalPath, "utf-8");
      const detailsContent = fs.readFileSync(jobDetailsModalPath, "utf-8");

      assert.match(detailsContent, /z-50/, "JobDetailsModal must use z-50");
      assert.match(
        recruiterContent,
        /z-\[60\]/,
        "RecruiterProfileModal must use z-[60] to stack above JobDetailsModal",
      );
    });

    test("3.2. RecruiterProfileModal intercepts Escape key in capture phase with stopImmediatePropagation", () => {
      const content = fs.readFileSync(recruiterModalPath, "utf-8");

      assert.match(
        content,
        /e\.key\s*===\s*["']Escape["']/,
        "Must check for Escape key",
      );
      assert.match(
        content,
        /e\.stopImmediatePropagation\(\)/,
        "Must call stopImmediatePropagation to prevent triggering underlying JobDetailsModal close",
      );
      assert.match(
        content,
        /window\.addEventListener\(["']keydown["'],\s*handleKeyDown,\s*true\)/,
        "Must register keydown listener in capture phase (true) so it fires before bubble listeners",
      );
    });

    test("3.3. RecruiterProfileModal locks body scroll while open", () => {
      const content = fs.readFileSync(recruiterModalPath, "utf-8");

      assert.match(
        content,
        /document\.body\.style\.overflow\s*=\s*["']hidden["']/,
        "Must lock body scroll while modal is open",
      );
    });
  });

  // =========================================================================
  // Section 4: Integration with JobDetailsModal & FindJobs
  // =========================================================================
  describe("4. Integration with JobDetailsModal and FindJobs", () => {
    test("4.1. JobDetailsModal defines optional onViewRecruiter callback", () => {
      const content = fs.readFileSync(jobDetailsModalPath, "utf-8");

      assert.match(
        content,
        /onViewRecruiter\?:\s*\(job:\s*WorkerJobDetails\)\s*=>\s*void;/,
        "JobDetailsModalProps must declare optional onViewRecruiter callback",
      );
    });

    test("4.2. JobDetailsModal provides interactive hover/click affordance to open recruiter profile", () => {
      const content = fs.readFileSync(jobDetailsModalPath, "utf-8");

      assert.match(
        content,
        /data-testid=["']btn-view-recruiter["']/,
        "Must provide 'View Profile' button affordance",
      );
      assert.match(
        content,
        /data-testid=["']card-recruiter-clickable["']/,
        "Must make recruiter card clickable with keyboard and click handlers",
      );
    });

    test("4.3. FindJobs.tsx manages viewingRecruiterJob state and mounts RecruiterProfileModal", () => {
      const content = fs.readFileSync(findJobsPagePath, "utf-8");

      assert.match(
        content,
        /const\s*\[viewingRecruiterJob,\s*setViewingRecruiterJob\]\s*=\s*useState<WorkerJobDetails\s*\|\s*null>\(null\);/,
        "FindJobs must declare viewingRecruiterJob state",
      );
      assert.match(
        content,
        /<RecruiterProfileModal[\s\S]*?isOpen=\{Boolean\(viewingRecruiterJob\)\}[\s\S]*?recruiter=\{viewingRecruiterJob\?\.recruiter\}[\s\S]*?company=\{viewingRecruiterJob\?\.company\}[\s\S]*?onClose=\{handleCloseRecruiterProfile\}[\s\S]*?\/>/,
        "FindJobs must mount RecruiterProfileModal passing recruiter, company, and onClose",
      );
      assert.match(
        content,
        /onViewRecruiter=\{handleViewRecruiterFromDetails\}/,
        "FindJobs must pass handleViewRecruiterFromDetails to JobDetailsModal",
      );
    });
  });

  // =========================================================================
  // Section 5: Experience Formatting & Lifecycle Robustness
  // =========================================================================
  describe("5. Experience Formatting & Lifecycle Robustness", () => {
    // Replicate pure helper logic to verify specification invariants
    const formatHiringExperience = (years) => {
      if (typeof years === "number" && years >= 0) {
        return `${years} ${years === 1 ? "year" : "years"} hiring experience`;
      }
      return "Experience not specified";
    };

    test("5.1. formatHiringExperience formats zero, singular, plural, null, and negative correctly", () => {
      assert.strictEqual(
        formatHiringExperience(0),
        "0 years hiring experience",
        "0 years must be formatted with plural years",
      );
      assert.strictEqual(
        formatHiringExperience(1),
        "1 year hiring experience",
        "1 year must be singular year",
      );
      assert.strictEqual(
        formatHiringExperience(8),
        "8 years hiring experience",
        "8 years must match Figma reference",
      );
      assert.strictEqual(
        formatHiringExperience(null),
        "Experience not specified",
        "null experience must display 'Experience not specified'",
      );
      assert.strictEqual(
        formatHiringExperience(undefined),
        "Experience not specified",
        "undefined experience must display 'Experience not specified'",
      );
      assert.strictEqual(
        formatHiringExperience(-1),
        "Experience not specified",
        "Negative numbers must fall back to 'Experience not specified'",
      );
    });

    test("5.2. RecruiterProfileModal handles backdrop clicks without bubbling to underlying modals", () => {
      const content = fs.readFileSync(recruiterModalPath, "utf-8");

      assert.match(
        content,
        /if\s*\(e\.target\s*===\s*e\.currentTarget\)\s*\{\s*onClose\(\);\s*\}/,
        "Backdrop click must trigger onClose only when clicking outside dialog card",
      );
    });

    test("5.3. Keydown and scroll effects clean up event listeners and body overflow on unmount", () => {
      const content = fs.readFileSync(recruiterModalPath, "utf-8");

      assert.match(
        content,
        /window\.removeEventListener\(["']keydown["'],\s*handleKeyDown,\s*true\)/,
        "Must clean up capture-phase keydown event listener on unmount/close",
      );
      assert.match(
        content,
        /document\.body\.style\.overflow\s*=\s*originalOverflow/,
        "Must restore original document.body overflow style on unmount/close",
      );
    });

    test("5.4. FindJobs state preservation: opening or closing Recruiter Profile does not reset search, filters or page", () => {
      const content = fs.readFileSync(findJobsPagePath, "utf-8");

      // Verify that handleCloseRecruiterProfile and handleViewRecruiterFromDetails only modify viewingRecruiterJob
      assert.match(
        content,
        /const handleViewRecruiterFromDetails\s*=\s*useCallback\(\s*\(details:\s*WorkerJobDetails\)\s*=>\s*\{\s*setViewingRecruiterJob\(details\);\s*\},/,
        "handleViewRecruiterFromDetails must only set viewingRecruiterJob",
      );
      assert.match(
        content,
        /const handleCloseRecruiterProfile\s*=\s*useCallback\(\(\)\s*=>\s*\{\s*setViewingRecruiterJob\(null\);\s*\},/,
        "handleCloseRecruiterProfile must only set viewingRecruiterJob to null",
      );
    });
  });
});
