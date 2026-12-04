import React, { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import {
  X,
  AlertCircle,
  Building2,
  MapPin,
  Calendar,
  DollarSign,
  Send,
} from "lucide-react";
import {
  type JobDiscoveryItem,
  type WorkerJobDetails,
  type ApplyJobPayload,
  type JobApplicationResponse,
  PaymentStructure,
  WorkType,
} from "@/types/job";
import {
  applyForJob,
  MAX_EXPECTED_PAY,
  getTodayDateString,
  validateExpectedPay,
  validateAvailableDate,
} from "@/lib/worker-api";
import { formatCompensation } from "./JobCard";

export interface ApplyJobModalProps {
  job: JobDiscoveryItem | WorkerJobDetails | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (application: JobApplicationResponse) => void;
  className?: string;
}

/**
 * Extracts a safe, user-friendly error message from an application submission failure.
 * Never exposes raw technical exceptions or internal backend details.
 */
// eslint-disable-next-line react-refresh/only-export-components
export const extractApplyErrorMessage = (error: unknown): string => {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    const data = error.response?.data as
      | { message?: string | string[]; errors?: string[] }
      | undefined;
    const validationErrors = Array.isArray(data?.errors)
      ? data.errors.filter(
          (msg) => typeof msg === "string" && msg.trim().length > 0,
        )
      : [];
    const backendMessage =
      validationErrors.length > 0
        ? validationErrors.join(", ")
        : Array.isArray(data?.message)
          ? data.message.join(", ")
          : typeof data?.message === "string"
            ? data.message.trim()
            : "";
    const lowerMessage = backendMessage.toLowerCase();

    if (status === 409) {
      if (lowerMessage.includes("already applied")) {
        return "You have already applied for this job.";
      }
      if (
        lowerMessage.includes("not open") ||
        lowerMessage.includes("closed")
      ) {
        return "This job is no longer open for applications.";
      }
      return "Unable to submit application because this job can no longer accept it.";
    }

    if (status === 404) {
      if (lowerMessage.includes("worker profile")) {
        return "Please complete your worker profile before applying for jobs.";
      }
      if (lowerMessage.includes("job")) {
        return "This job posting could not be found or is no longer available.";
      }
      return "The requested job or worker profile could not be found.";
    }

    if (status === 400) {
      if (backendMessage) {
        return backendMessage;
      }
      return "Please check your expected pay and available date and try again.";
    }

    if (status === 401) {
      return "Your session has expired. Please sign in again to apply.";
    }

    if (status === 403) {
      return "Only worker accounts can apply for jobs.";
    }

    if (!error.response) {
      return "Network error. Please check your connection and try again.";
    }

    return "Failed to submit application. Please try again.";
  }

  return "An unexpected error occurred while submitting your application.";
};

export const ApplyJobModal: React.FC<ApplyJobModalProps> = ({
  job,
  isOpen,
  onClose,
  onSuccess,
  className = "",
}) => {
  const [expectedPayInput, setExpectedPayInput] = useState<string>("");
  const [availableDateInput, setAvailableDateInput] = useState<string>("");
  const [expectedPayError, setExpectedPayError] = useState<string | null>(null);
  const [availableDateError, setAvailableDateError] = useState<string | null>(
    null,
  );
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Synchronous guard against rapid duplicate submit triggers before React re-renders
  const isSubmittingRef = useRef<boolean>(false);

  const resetFormState = useCallback(() => {
    setExpectedPayInput("");
    setAvailableDateInput("");
    setExpectedPayError(null);
    setAvailableDateError(null);
    setSubmitError(null);
    setIsSubmitting(false);
    isSubmittingRef.current = false;
  }, []);

  // Reset fields cleanly whenever modal opens, closes, or target job changes
  useEffect(() => {
    queueMicrotask(() => {
      resetFormState();
    });
  }, [isOpen, job?.id, resetFormState]);

  const handleClose = useCallback(() => {
    if (isSubmittingRef.current || isSubmitting) return;
    resetFormState();
    onClose();
  }, [isSubmitting, resetFormState, onClose]);

  const isModalActive = Boolean(isOpen && job);

  // Capture-phase Escape handler ensures first Escape closes only this modal
  useEffect(() => {
    if (!isModalActive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (!isSubmittingRef.current && !isSubmitting) {
          handleClose();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [isModalActive, isSubmitting, handleClose]);

  // Lock body scroll while modal is open and restore cleanly even on simultaneous modal closes
  useEffect(() => {
    if (!isModalActive) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      const hasRemainingDialog = Boolean(
        document.querySelector('[role="dialog"][aria-modal="true"]'),
      );
      if (hasRemainingDialog) {
        document.body.style.overflow = "hidden";
      } else {
        document.body.style.overflow =
          originalOverflow === "hidden" ? "" : originalOverflow;
      }
    };
  }, [isModalActive]);

  const handleExpectedPayChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setExpectedPayInput(e.target.value);
    if (expectedPayError) setExpectedPayError(null);
    if (submitError) setSubmitError(null);
  };

  const handleAvailableDateChange = (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    setAvailableDateInput(e.target.value);
    if (availableDateError) setAvailableDateError(null);
    if (submitError) setSubmitError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!job || isSubmitting || isSubmittingRef.current) return;

    const now = new Date();
    const timezoneOffsetMinutes = now.getTimezoneOffset();
    const todayString = getTodayDateString(now, timezoneOffsetMinutes);
    const payCheck = validateExpectedPay(expectedPayInput);
    const dateError = validateAvailableDate(availableDateInput, todayString);

    setExpectedPayError(payCheck.error);
    setAvailableDateError(dateError);

    if (payCheck.error || dateError) {
      return;
    }

    const payload: ApplyJobPayload = {};
    if (payCheck.value !== undefined) {
      payload.expectedPay = payCheck.value;
    }
    const trimmedDate = availableDateInput.trim();
    if (trimmedDate) {
      payload.availableDate = trimmedDate;
      payload.timezoneOffsetMinutes = timezoneOffsetMinutes;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const application = await applyForJob(job.id, payload);
      resetFormState();
      onSuccess?.(application);
      onClose();
    } catch (err: unknown) {
      setSubmitError(extractApplyErrorMessage(err));
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (!isOpen || !job) {
    return null;
  }

  const companyName = job.company?.name?.trim() || "Independent Recruiter";
  const isLocal = job.workType === WorkType.LOCAL;
  const displayLocation =
    job.jobLocation?.trim() || (isLocal ? "Local on-site" : "Remote");
  const { amount: compensationAmount, label: compensationLabel } =
    formatCompensation(job);
  const isHourly = job.paymentStructure === PaymentStructure.HOURLY;
  const todayDateString = getTodayDateString();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="apply-modal-title"
      data-testid="apply-job-modal-backdrop"
      onClick={handleClose}
      className={`fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 overflow-y-auto ${className}`}
    >
      <div
        data-testid="apply-job-modal-content"
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-slate-100 overflow-hidden relative p-6 sm:p-7 transition-all my-auto"
      >
        {/* Header Row */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="apply-modal-title"
              className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900"
            >
              Apply for Job
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Submit your application below. Both fields are optional.
            </p>
          </div>
          <button
            type="button"
            data-testid="btn-close-apply-modal"
            onClick={handleClose}
            disabled={isSubmitting}
            aria-label="Close application modal"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Job Summary Card */}
        <div
          data-testid="apply-job-summary"
          className="mt-5 rounded-xl bg-slate-50/90 border border-slate-200/80 p-4 space-y-2.5"
        >
          <h3
            data-testid="apply-job-title"
            className="text-sm sm:text-base font-bold text-slate-900 leading-snug"
          >
            {job.title}
          </h3>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
            <span
              data-testid="apply-job-company"
              className="inline-flex items-center gap-1.5 font-medium"
            >
              <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              {companyName}
            </span>

            <span
              data-testid="apply-job-location"
              className="inline-flex items-center gap-1.5"
            >
              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              {displayLocation}
            </span>
          </div>

          <div
            data-testid="apply-job-compensation"
            className="pt-2 border-t border-slate-200/70 flex items-center justify-between gap-2 text-xs"
          >
            <span className="text-slate-500 font-medium">
              Posted compensation
            </span>
            <span className="inline-flex items-baseline gap-1.5 font-bold text-slate-900">
              <span>{compensationAmount}</span>
              <span className="text-[11px] font-medium text-slate-500">
                ({compensationLabel})
              </span>
            </span>
          </div>
        </div>

        {/* Application Form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          className="mt-5 space-y-4"
        >
          {/* Submission Error Banner */}
          {submitError && (
            <div
              role="alert"
              data-testid="apply-submit-error"
              className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-start gap-2.5 text-xs sm:text-sm text-rose-700"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          {/* Optional Expected Pay */}
          <div className="space-y-1.5">
            <label
              htmlFor="apply-expected-pay"
              className="block text-xs sm:text-sm font-semibold text-slate-800"
            >
              {isHourly
                ? "Expected hourly rate (optional)"
                : "Expected fixed pay (optional)"}
            </label>
            <div className="relative">
              <DollarSign className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="apply-expected-pay"
                data-testid="input-expected-pay"
                type="number"
                min="0.01"
                max={MAX_EXPECTED_PAY}
                step="0.01"
                inputMode="decimal"
                value={expectedPayInput}
                onChange={handleExpectedPayChange}
                disabled={isSubmitting}
                placeholder={isHourly ? "e.g. 25.00" : "e.g. 150.00"}
                aria-invalid={Boolean(expectedPayError)}
                aria-describedby={
                  expectedPayError
                    ? "expected-pay-error"
                    : "expected-pay-helper"
                }
                className={`w-full pl-9 pr-14 py-2.5 rounded-xl border bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 transition-colors disabled:bg-slate-50 disabled:text-slate-500 disabled:cursor-not-allowed ${
                  expectedPayError
                    ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500/20"
                    : "border-slate-200 focus:border-[#1877f2] focus:ring-[#1877f2]/20"
                }`}
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400 pointer-events-none">
                {isHourly ? "/hr" : "USD"}
              </span>
            </div>
            {expectedPayError ? (
              <p
                id="expected-pay-error"
                data-testid="expected-pay-error"
                role="alert"
                className="text-xs text-rose-600 font-medium"
              >
                {expectedPayError}
              </p>
            ) : (
              <p
                id="expected-pay-helper"
                className="text-[11px] text-slate-500"
              >
                {isHourly
                  ? "Enter your desired hourly rate (max 2 decimals), or leave blank for the posted rate."
                  : "Enter your desired fixed payment amount (max 2 decimals), or leave blank for the posted budget."}
              </p>
            )}
          </div>

          {/* Optional Available Date */}
          <div className="space-y-1.5">
            <label
              htmlFor="apply-available-date"
              className="block text-xs sm:text-sm font-semibold text-slate-800"
            >
              Available date (optional)
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="apply-available-date"
                data-testid="input-available-date"
                type="date"
                min={todayDateString}
                value={availableDateInput}
                onChange={handleAvailableDateChange}
                disabled={isSubmitting}
                aria-invalid={Boolean(availableDateError)}
                aria-describedby={
                  availableDateError
                    ? "available-date-error"
                    : "available-date-helper"
                }
                className={`w-full pl-9 pr-3.5 py-2.5 rounded-xl border bg-white text-sm text-slate-900 focus:outline-hidden focus:ring-2 transition-colors disabled:bg-slate-50 disabled:text-slate-500 disabled:cursor-not-allowed ${
                  availableDateError
                    ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500/20"
                    : "border-slate-200 focus:border-[#1877f2] focus:ring-[#1877f2]/20"
                }`}
              />
            </div>
            {availableDateError ? (
              <p
                id="available-date-error"
                data-testid="available-date-error"
                role="alert"
                className="text-xs text-rose-600 font-medium"
              >
                {availableDateError}
              </p>
            ) : (
              <p
                id="available-date-helper"
                className="text-[11px] text-slate-500"
              >
                Select today or a future date you can start working, or leave
                blank if flexible.
              </p>
            )}
          </div>

          {/* Footer Actions */}
          <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              data-testid="btn-cancel-apply"
              onClick={handleClose}
              disabled={isSubmitting}
              className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancel
            </button>

            <button
              type="submit"
              data-testid="btn-submit-apply"
              disabled={isSubmitting}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#1877f2] hover:bg-[#1565cc] text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  Submitting...
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  Submit Application
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ApplyJobModal;
