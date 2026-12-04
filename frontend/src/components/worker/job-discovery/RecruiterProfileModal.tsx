import React, { useEffect } from "react";
import { X, Briefcase, Building2, MessageSquareQuote } from "lucide-react";
import type {
  WorkerJobDetailsRecruiter,
  WorkerJobDetailsCompany,
} from "@/types/job";

export interface RecruiterProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  recruiter?: WorkerJobDetailsRecruiter | null;
  company?: WorkerJobDetailsCompany | null;
  className?: string;
}

/**
 * Formats recruiter years of hiring experience into human-readable label.
 * Handles 0, singular 1, plural >1, and null/undefined safely.
 */
// eslint-disable-next-line react-refresh/only-export-components
export const formatHiringExperience = (
  years: number | null | undefined,
): string => {
  if (typeof years === "number" && years >= 0) {
    return `${years} ${years === 1 ? "year" : "years"} hiring experience`;
  }
  return "Experience not specified";
};

export const RecruiterProfileModal: React.FC<RecruiterProfileModalProps> = ({
  isOpen,
  onClose,
  recruiter,
  company,
  className = "",
}) => {
  // Capture-phase keydown handler ensures Escape closes only this top-level modal
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [isOpen, onClose]);

  // Lock body scroll while open
  useEffect(() => {
    if (isOpen) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const recruiterInitials =
    recruiter?.name
      ?.split(" ")
      .map((part) => part[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() || "R";

  const designationParts = [
    recruiter?.roleTitle?.trim(),
    company?.name?.trim(),
    recruiter?.location?.trim(),
  ].filter(Boolean);
  const designation =
    designationParts.length > 0 ? designationParts.join(" · ") : null;

  const experienceText =
    typeof recruiter?.yearsExperience === "number" &&
    recruiter.yearsExperience >= 0
      ? formatHiringExperience(recruiter.yearsExperience)
      : null;

  const aboutText = recruiter?.bio?.trim()
    ? recruiter.bio.trim()
    : company?.about?.trim()
      ? company.about.trim()
      : null;
  const isCompanyFallback =
    !recruiter?.bio?.trim() && Boolean(company?.about?.trim());

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="recruiter-profile-heading"
      data-testid="recruiter-profile-modal"
      className={`fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto ${className}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-100 flex flex-col max-h-[90vh] overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 flex items-start justify-between shrink-0 bg-white">
          <div>
            <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              RECRUITER PROFILE
            </span>
            <h2
              id="recruiter-profile-heading"
              className="text-base sm:text-lg font-bold text-slate-900 mt-0.5"
            >
              Recruiter and company details
            </h2>
          </div>

          <button
            type="button"
            data-testid="btn-close-recruiter-x"
            onClick={onClose}
            aria-label="Close recruiter profile dialog"
            className="p-1.5 -mr-1.5 -mt-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div
          data-testid="recruiter-profile-body"
          className="px-6 py-6 overflow-y-auto space-y-6 flex-1 text-slate-700 text-xs sm:text-sm"
        >
          {/* 1. Identity & Rating Overview Card */}
          <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-2xs flex flex-col md:flex-row gap-5 justify-between items-start">
            <div className="flex items-start gap-4 flex-1 min-w-0">
              {recruiter?.avatarUrl ? (
                <img
                  src={recruiter.avatarUrl}
                  alt={recruiter.name}
                  data-testid="recruiter-avatar"
                  className="w-14 h-14 rounded-full object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div
                  data-testid="recruiter-avatar-fallback"
                  className="w-14 h-14 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 font-bold text-base shrink-0 shadow-2xs"
                >
                  {recruiterInitials}
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-1.5">
                <h3
                  data-testid="recruiter-name"
                  className="text-base sm:text-lg font-bold text-slate-900 truncate"
                >
                  {recruiter?.name || "Recruiter"}
                </h3>

                {designation && (
                  <p
                    data-testid="recruiter-designation"
                    className="text-xs text-slate-500 line-clamp-2"
                  >
                    {designation}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {experienceText ? (
                    <span
                      data-testid="recruiter-experience-badge"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px] font-medium text-slate-700 shadow-2xs"
                    >
                      <Briefcase className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{experienceText}</span>
                    </span>
                  ) : (
                    <span
                      data-testid="recruiter-experience-empty"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px] font-medium text-slate-500 shadow-2xs"
                    >
                      <Briefcase className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>Experience not specified</span>
                    </span>
                  )}

                  {company?.name && (
                    <span
                      data-testid="recruiter-company-badge"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px] font-medium text-slate-700 shadow-2xs truncate max-w-[200px]"
                    >
                      {company.logoUrl ? (
                        <img
                          src={company.logoUrl}
                          alt={company.name}
                          className="w-3.5 h-3.5 rounded-xs object-cover shrink-0"
                        />
                      ) : (
                        <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                      <span className="truncate">{company.name}</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Rating Box - Empty State per Feature 6 boundaries */}
            <div
              data-testid="rating-summary-box"
              className="w-full md:w-auto md:min-w-[140px] rounded-xl border border-slate-100 bg-slate-50/70 p-4 text-center shrink-0 space-y-1 shadow-2xs"
            >
              <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                OVERALL RATING
              </span>
              <div
                data-testid="rating-empty-state"
                className="text-base sm:text-lg font-bold text-slate-600"
              >
                No ratings yet
              </div>
              <p
                data-testid="rating-reviews-count"
                className="text-[11px] text-slate-400"
              >
                0 worker reviews
              </p>
            </div>
          </div>

          {/* 2. About the Recruiter Section */}
          <section
            data-testid="section-recruiter-about"
            aria-labelledby="about-recruiter-heading"
            className="space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <h4
                id="about-recruiter-heading"
                className="text-xs sm:text-sm font-bold text-slate-900"
              >
                About the recruiter
              </h4>
              {isCompanyFallback && (
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                  Company Overview
                </span>
              )}
            </div>

            <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4 sm:p-5 text-xs sm:text-sm text-slate-600 leading-relaxed shadow-2xs">
              {aboutText ? (
                <p
                  data-testid="recruiter-about-text"
                  className="whitespace-pre-line"
                >
                  {aboutText}
                </p>
              ) : (
                <p
                  data-testid="recruiter-about-empty"
                  className="text-slate-400 italic"
                >
                  No bio or company description available for this recruiter.
                </p>
              )}
            </div>
          </section>

          {/* 3. Recent Feedback Section */}
          <section
            data-testid="section-recruiter-feedback"
            aria-labelledby="feedback-heading"
            className="space-y-2.5"
          >
            <h4
              id="feedback-heading"
              className="text-xs sm:text-sm font-bold text-slate-900"
            >
              Recent feedback
            </h4>

            <div
              data-testid="feedback-empty-state"
              className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center space-y-2 shadow-2xs"
            >
              <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <MessageSquareQuote className="w-5 h-5 stroke-[1.75]" />
              </div>
              <div className="space-y-1">
                <p className="text-xs sm:text-sm font-semibold text-slate-700">
                  No worker feedback yet
                </p>
                <p className="text-[11px] sm:text-xs text-slate-400 max-w-sm mx-auto">
                  Worker feedback and ratings will appear here after completed
                  shifts once reviews are implemented.
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-slate-400 text-center sm:text-left max-w-sm">
            Workers can review both recruiter support and company experience
            after each completed shift.
          </p>

          <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
            <button
              type="button"
              data-testid="btn-back-to-job"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold transition-colors shadow-2xs cursor-pointer w-full sm:w-auto"
            >
              Back to job
            </button>

            <button
              type="button"
              data-testid="btn-message-recruiter"
              disabled
              title="Messaging will be available in an upcoming update"
              className="px-4 py-2 rounded-xl bg-[#1877f2] text-white text-xs sm:text-sm font-semibold opacity-50 cursor-not-allowed shadow-2xs w-full sm:w-auto"
            >
              Message
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
