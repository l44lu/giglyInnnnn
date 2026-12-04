import React, { useState, useEffect, useRef, useCallback } from "react";
import { Link, useParams } from "react-router-dom";
import axios from "axios";
import Swal from "sweetalert2";
import {
  ArrowLeft,
  ArrowUpDown,
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  DollarSign,
  Globe,
  History,
  Inbox,
  Loader2,
  MapPin,
  RotateCw,
  Search,
  Sparkles,
  Users,
  X,
  AlertCircle,
} from "lucide-react";
import { RecruiterSidebar } from "@/components/recruiter/RecruiterSidebar";
import { JobPagination } from "@/components/worker/job-discovery/JobPagination";
import {
  getRecruiterJobApplications,
  shortlistJobApplication,
  acceptJobApplication,
  rejectJobApplication,
} from "@/lib/job-api";
import {
  JobApplicationReasonCode,
  JobApplicationSortBy,
  JobApplicationStatus,
  JobStatus,
  PaymentStructure,
  WorkType,
  type GetJobApplicationsQuery,
  type GetJobApplicationsResponse,
  type JobApplicationJobInfo,
  type JobApplicationsSummary,
  type PaginationMetadata,
  type RecruiterJobApplicationItem,
} from "@/types/job";

const PAGE_LIMIT = 10;

interface StatusTabConfig {
  id: JobApplicationStatus | "all";
  label: string;
  getCount: (summary?: JobApplicationsSummary | null) => number;
}

const APPLICATION_STATUS_TABS: StatusTabConfig[] = [
  { id: "all", label: "All applicants", getCount: (s) => s?.total ?? 0 },
  {
    id: JobApplicationStatus.PENDING,
    label: "Pending",
    getCount: (s) => s?.pending ?? 0,
  },
  {
    id: JobApplicationStatus.SHORTLISTED,
    label: "Shortlisted",
    getCount: (s) => s?.shortlisted ?? 0,
  },
  {
    id: JobApplicationStatus.ACCEPTED,
    label: "Accepted",
    getCount: (s) => s?.accepted ?? 0,
  },
  {
    id: JobApplicationStatus.REJECTED,
    label: "Rejected",
    getCount: (s) => s?.rejected ?? 0,
  },
  {
    id: JobApplicationStatus.WITHDRAWN,
    label: "Withdrawn",
    getCount: (s) => s?.withdrawn ?? 0,
  },
];

const SORT_OPTIONS: Array<{ value: JobApplicationSortBy; label: string }> = [
  { value: JobApplicationSortBy.RECENT, label: "Sort: Most recent" },
  { value: JobApplicationSortBy.OLDEST, label: "Sort: Oldest" },
  {
    value: JobApplicationSortBy.EXPECTED_PAY_ASC,
    label: "Expected pay: Low to high",
  },
  {
    value: JobApplicationSortBy.EXPECTED_PAY_DESC,
    label: "Expected pay: High to low",
  },
  {
    value: JobApplicationSortBy.AVAILABLE_DATE_ASC,
    label: "Available date: Earliest first",
  },
];

const extractErrorDetails = (
  error: unknown,
): { status?: number; message: string } => {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    const data = error.response?.data as
      | { message?: string | string[] }
      | undefined;

    if (status === 403) {
      return {
        status,
        message:
          "You do not have permission to view applicants for this job posting.",
      };
    }
    if (status === 404) {
      return {
        status,
        message: "This job posting could not be found.",
      };
    }
    if (data?.message) {
      return {
        status,
        message: Array.isArray(data.message)
          ? data.message.join(", ")
          : data.message,
      };
    }
    if (error.message) {
      return { status, message: error.message };
    }
  }
  if (error instanceof Error) {
    return { message: error.message };
  }
  return {
    message: "Failed to load applicants. Please try again.",
  };
};

const isAbortError = (error: unknown): boolean => {
  if (axios.isCancel(error)) {
    return true;
  }
  if (axios.isAxiosError(error) && error.code === "ERR_CANCELED") {
    return true;
  }
  return error instanceof DOMException && error.name === "AbortError";
};

function getInitials(firstName?: string, lastName?: string): string {
  const first = firstName?.trim().charAt(0) ?? "";
  const last = lastName?.trim().charAt(0) ?? "";
  const combined = `${first}${last}`.toUpperCase();
  return combined || "W";
}

function formatDateTime(dateString: string | null | undefined): string {
  if (!dateString) return "—";
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatCalendarDate(dateString: string | null | undefined): string {
  if (!dateString) return "—";
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateString);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const monthIndex = Number(dateOnlyMatch[2]) - 1;
    const day = Number(dateOnlyMatch[3]);
    const utcDate = new Date(Date.UTC(year, monthIndex, day));
    if (!isNaN(utcDate.getTime())) {
      return utcDate.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      });
    }
  }
  return formatDateTime(dateString);
}

function formatJobPay(job: JobApplicationJobInfo): string {
  if (job.paymentStructure === PaymentStructure.HOURLY) {
    return job.hourlyRate !== null
      ? `$${job.hourlyRate.toLocaleString()}/hr`
      : "Hourly rate TBD";
  }
  return job.budgetAmount !== null
    ? `Fixed $${job.budgetAmount.toLocaleString()}`
    : "Fixed budget TBD";
}

function formatExpectedPay(
  expectedPay: number | null,
  paymentStructure?: PaymentStructure,
): string {
  if (expectedPay === null) return "Not specified";
  const formatted = `$${expectedPay.toLocaleString()}`;
  return paymentStructure === PaymentStructure.HOURLY
    ? `${formatted}/hr`
    : formatted;
}

function formatAvailabilityStatus(status: string): string {
  if (!status) return "Unknown";
  return status
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function formatReasonCode(reasonCode: string): string {
  switch (reasonCode) {
    case JobApplicationReasonCode.APPLICATION_SUBMITTED:
      return "Application submitted";
    case JobApplicationReasonCode.RECRUITER_SHORTLISTED:
      return "Shortlisted by recruiter";
    case JobApplicationReasonCode.RECRUITER_ACCEPTED:
      return "Accepted by recruiter";
    case JobApplicationReasonCode.RECRUITER_REJECTED:
      return "Rejected by recruiter";
    case JobApplicationReasonCode.JOB_FILLED:
      return "Job filled";
    case JobApplicationReasonCode.SCHEDULE_CONFLICT:
      return "Schedule conflict";
    case JobApplicationReasonCode.LEGACY_BASELINE:
      return "Recorded status";
    default:
      return reasonCode
        .toLowerCase()
        .split("_")
        .filter(Boolean)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ");
  }
}

function renderJobStatusBadge(status: JobStatus) {
  switch (status) {
    case JobStatus.OPEN:
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
          Active
        </span>
      );
    case JobStatus.DRAFT:
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200/80">
          Draft
        </span>
      );
    case JobStatus.PAUSED:
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
          Paused
        </span>
      );
    case JobStatus.FILLED:
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200/80">
          Filled
        </span>
      );
    case JobStatus.COMPLETED:
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200/80">
          Completed
        </span>
      );
    case JobStatus.CANCELLED:
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200/80">
          Cancelled
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
          {status}
        </span>
      );
  }
}

function renderApplicationStatusBadge(status: JobApplicationStatus) {
  switch (status) {
    case JobApplicationStatus.PENDING:
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200/80">
          Pending
        </span>
      );
    case JobApplicationStatus.SHORTLISTED:
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200/80">
          Shortlisted
        </span>
      );
    case JobApplicationStatus.ACCEPTED:
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
          Accepted
        </span>
      );
    case JobApplicationStatus.REJECTED:
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200/80">
          Rejected
        </span>
      );
    case JobApplicationStatus.WITHDRAWN:
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
          Withdrawn
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
          {status}
        </span>
      );
  }
}

const getEligibleActions = (
  appStatus: JobApplicationStatus,
  jobStatus?: JobStatus,
  acceptedCount = 0,
  workersNeeded = 1,
): { canShortlist: boolean; canAccept: boolean; canReject: boolean } => {
  if (
    !jobStatus ||
    jobStatus === JobStatus.FILLED ||
    jobStatus === JobStatus.CANCELLED ||
    jobStatus === JobStatus.COMPLETED ||
    jobStatus === JobStatus.DRAFT
  ) {
    return { canShortlist: false, canAccept: false, canReject: false };
  }

  const hasCapacity = acceptedCount < workersNeeded;

  if (appStatus === JobApplicationStatus.PENDING) {
    if (jobStatus === JobStatus.OPEN) {
      return {
        canShortlist: true,
        canAccept: hasCapacity,
        canReject: true,
      };
    }
    if (jobStatus === JobStatus.PAUSED) {
      return {
        canShortlist: true,
        canAccept: false,
        canReject: true,
      };
    }
  }

  if (appStatus === JobApplicationStatus.SHORTLISTED) {
    if (jobStatus === JobStatus.OPEN) {
      return {
        canShortlist: false,
        canAccept: hasCapacity,
        canReject: true,
      };
    }
    if (jobStatus === JobStatus.PAUSED) {
      return {
        canShortlist: false,
        canAccept: false,
        canReject: true,
      };
    }
  }

  return { canShortlist: false, canAccept: false, canReject: false };
};

const JobApplicantsView: React.FC<{ jobId: string }> = ({ jobId }) => {
  // Remote data state
  const [data, setData] = useState<GetJobApplicationsResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorState, setErrorState] = useState<{
    status?: number;
    message: string;
  } | null>(null);

  // Hiring action in-flight state (prevents duplicate submissions)
  const [actionLoading, setActionLoading] = useState<{
    applicationId: string;
    action: "shortlist" | "accept" | "reject";
  } | null>(null);

  const isMountedRef = useRef<boolean>(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Query control state (server-side filtering, sorting, and pagination)
  const [selectedStatus, setSelectedStatus] = useState<
    JobApplicationStatus | undefined
  >(undefined);
  const [searchInput, setSearchInput] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [sortBy, setSortBy] = useState<JobApplicationSortBy>(
    JobApplicationSortBy.RECENT,
  );
  const [page, setPage] = useState<number>(1);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const requestIdRef = useRef<number>(0);

  // Debounce search input (350ms, matching FindJobs convention)
  useEffect(() => {
    const timer = setTimeout(
      () => {
        setDebouncedSearch(searchInput);
      },
      searchInput === "" ? 0 : 350,
    );

    return () => {
      clearTimeout(timer);
    };
  }, [searchInput]);

  // Fetch applicants whenever job ID or backend query params change
  useEffect(() => {
    let isCancelled = false;
    const controller = new AbortController();
    const currentRequestId = ++requestIdRef.current;

    const query: GetJobApplicationsQuery = {
      status: selectedStatus,
      search: debouncedSearch.trim() || undefined,
      page,
      limit: PAGE_LIMIT,
      sortBy,
    };

    queueMicrotask(() => {
      if (!isCancelled && currentRequestId === requestIdRef.current) {
        setIsLoading(true);
        setErrorState(null);
      }
    });

    const loadApplicants = async () => {
      try {
        const response = await getRecruiterJobApplications(jobId, query, {
          signal: controller.signal,
        });
        if (!isCancelled && currentRequestId === requestIdRef.current) {
          setData(response);
          setErrorState(null);
          // If a status mutation emptied the current page > 1, clamp to the new totalPages
          if (
            response.pagination.totalPages > 0 &&
            page > response.pagination.totalPages
          ) {
            setPage(response.pagination.totalPages);
          }
        }
      } catch (err: unknown) {
        if (isAbortError(err)) {
          return;
        }
        if (!isCancelled && currentRequestId === requestIdRef.current) {
          setErrorState(extractErrorDetails(err));
        }
      } finally {
        if (!isCancelled && currentRequestId === requestIdRef.current) {
          setIsLoading(false);
        }
      }
    };

    void loadApplicants();

    return () => {
      isCancelled = true;
      controller.abort();
    };
  }, [jobId, selectedStatus, debouncedSearch, page, sortBy, reloadNonce]);

  const handleStatusChange = useCallback(
    (tabId: JobApplicationStatus | "all") => {
      const nextStatus = tabId === "all" ? undefined : tabId;
      setSelectedStatus(nextStatus);
      setPage(1);
    },
    [],
  );

  const handleSearchChange = useCallback((value: string) => {
    setSearchInput(value);
    setPage(1);
  }, []);

  const handleSortChange = useCallback((nextSort: JobApplicationSortBy) => {
    setSortBy(nextSort);
    setPage(1);
  }, []);

  const handleClearFilters = useCallback(() => {
    setSelectedStatus(undefined);
    setSearchInput("");
    setDebouncedSearch("");
    setSortBy(JobApplicationSortBy.RECENT);
    setPage(1);
  }, []);

  const handlePageChange = useCallback((nextPage: number) => {
    setPage(nextPage);
  }, []);

  const handleRefresh = useCallback(() => {
    setReloadNonce((prev) => prev + 1);
  }, []);

  const job = data?.job ?? null;
  const summary = data?.summary ?? null;
  const items: RecruiterJobApplicationItem[] = data?.items ?? [];
  const pagination: PaginationMetadata = data?.pagination ?? {
    total: 0,
    page,
    limit: PAGE_LIMIT,
    totalPages: 0,
  };

  const handleShortlist = async (item: RecruiterJobApplicationItem) => {
    if (actionLoading !== null) return;
    const workerName =
      `${item.worker.firstName} ${item.worker.lastName}`.trim() || "Applicant";

    setActionLoading({ applicationId: item.id, action: "shortlist" });
    try {
      await shortlistJobApplication(jobId, item.id);
      if (!isMountedRef.current) return;

      await Swal.fire({
        icon: "success",
        title: "Applicant Shortlisted",
        text: `${workerName} has been shortlisted for this job.`,
        timer: 2000,
        showConfirmButton: false,
      });
      handleRefresh();
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      const details = extractErrorDetails(err);
      await Swal.fire({
        icon: "error",
        title: "Failed to Shortlist",
        text: details.message,
      });
      if (details.status === 404 || details.status === 409) {
        handleRefresh();
      }
    } finally {
      if (isMountedRef.current) {
        setActionLoading(null);
      }
    }
  };

  const handleAccept = async (item: RecruiterJobApplicationItem) => {
    if (actionLoading !== null || !job) return;
    const workerName =
      `${item.worker.firstName} ${item.worker.lastName}`.trim() || "Applicant";
    const isFinalVacancy = job.acceptedCount + 1 >= job.workersNeeded;

    let confirmHtml = `<div class="space-y-3 text-left text-sm text-slate-600">
      <p>Are you sure you want to hire <strong>${workerName}</strong> for <strong>${job.title}</strong>?</p>
      <div class="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
        <div class="flex justify-between">
          <span class="text-slate-500">Current hires:</span>
          <strong class="text-slate-800">${job.acceptedCount} of ${job.workersNeeded} needed</strong>
        </div>
        <div class="flex justify-between">
          <span class="text-slate-500">After this hire:</span>
          <strong class="text-emerald-700 font-semibold">${job.acceptedCount + 1} of ${job.workersNeeded}</strong>
        </div>
      </div>`;

    if (isFinalVacancy) {
      confirmHtml += `
      <div class="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 font-medium">
        ⚠️ <strong>Final Opening:</strong> Accepting this candidate will mark the job as <strong>FILLED</strong> and automatically reject all remaining pending and shortlisted applicants.
      </div>`;
    }

    confirmHtml += `</div>`;

    const result = await Swal.fire({
      title: "Accept Applicant?",
      html: confirmHtml,
      icon: isFinalVacancy ? "warning" : "question",
      input: "textarea",
      inputPlaceholder: "Optional note (max 500 characters)...",
      inputAttributes: {
        maxlength: "500",
        "aria-label": "Optional reason note",
      },
      showCancelButton: true,
      confirmButtonText: isFinalVacancy
        ? "Yes, hire & fill job"
        : "Yes, accept applicant",
      cancelButtonText: "Cancel",
      confirmButtonColor: "#1877f2",
      cancelButtonColor: "#64748b",
      inputValidator: (value) => {
        if (value && value.trim().length > 500) {
          return "Reason note cannot exceed 500 characters";
        }
        return null;
      },
    });

    if (!result.isConfirmed) return;

    const rawNote = typeof result.value === "string" ? result.value : undefined;
    const reasonNote = rawNote?.trim() ? rawNote.trim() : undefined;

    setActionLoading({ applicationId: item.id, action: "accept" });
    try {
      const res = await acceptJobApplication(jobId, item.id, { reasonNote });
      if (!isMountedRef.current) return;

      if (res.jobFilled) {
        await Swal.fire({
          icon: "success",
          title: "Job Filled & Worker Hired!",
          text:
            res.autoRejectedCount > 0
              ? `${workerName} was accepted. The job reached full capacity (${res.acceptedCount}/${res.workersNeeded}), and ${res.autoRejectedCount} remaining candidate${res.autoRejectedCount > 1 ? "s were" : " was"} automatically rejected.`
              : `${workerName} was accepted and the job is now filled (${res.acceptedCount}/${res.workersNeeded}).`,
        });
      } else {
        await Swal.fire({
          icon: "success",
          title: "Applicant Accepted",
          text: `${workerName} has been hired (${res.acceptedCount} of ${res.workersNeeded} positions filled).`,
          timer: 2500,
          showConfirmButton: false,
        });
      }
      handleRefresh();
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      const details = extractErrorDetails(err);
      await Swal.fire({
        icon: "error",
        title: "Failed to Accept",
        text: details.message,
      });
      if (details.status === 404 || details.status === 409) {
        handleRefresh();
      }
    } finally {
      if (isMountedRef.current) {
        setActionLoading(null);
      }
    }
  };

  const handleReject = async (item: RecruiterJobApplicationItem) => {
    if (actionLoading !== null || !job) return;
    const workerName =
      `${item.worker.firstName} ${item.worker.lastName}`.trim() || "Applicant";

    const result = await Swal.fire({
      title: "Reject Applicant?",
      text: `Are you sure you want to reject ${workerName}? They will no longer be considered for "${job.title}".`,
      icon: "warning",
      input: "textarea",
      inputPlaceholder: "Optional reason for rejection (max 500 characters)...",
      inputAttributes: {
        maxlength: "500",
        "aria-label": "Optional rejection note",
      },
      showCancelButton: true,
      confirmButtonText: "Yes, reject",
      cancelButtonText: "Cancel",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
      inputValidator: (value) => {
        if (value && value.trim().length > 500) {
          return "Reason note cannot exceed 500 characters";
        }
        return null;
      },
    });

    if (!result.isConfirmed) return;

    const rawNote = typeof result.value === "string" ? result.value : undefined;
    const reasonNote = rawNote?.trim() ? rawNote.trim() : undefined;

    setActionLoading({ applicationId: item.id, action: "reject" });
    try {
      await rejectJobApplication(jobId, item.id, { reasonNote });
      if (!isMountedRef.current) return;

      await Swal.fire({
        icon: "success",
        title: "Applicant Rejected",
        text: `${workerName} has been marked as rejected.`,
        timer: 2000,
        showConfirmButton: false,
      });
      handleRefresh();
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      const details = extractErrorDetails(err);
      await Swal.fire({
        icon: "error",
        title: "Failed to Reject",
        text: details.message,
      });
      if (details.status === 404 || details.status === 409) {
        handleRefresh();
      }
    } finally {
      if (isMountedRef.current) {
        setActionLoading(null);
      }
    }
  };

  const hasActiveFilters =
    selectedStatus !== undefined || debouncedSearch.trim().length > 0;
  const isInitialLoadError = Boolean(errorState && !data);

  return (
    <div className="flex min-h-screen bg-slate-50/50 text-slate-900 antialiased font-sans">
      <RecruiterSidebar activeTab="my-postings" />

      <main className="flex-1 min-w-0 overflow-y-auto">
        <div className="max-w-7xl mx-auto px-6 py-8 sm:px-8 sm:py-10 space-y-6">
          {/* Top Navigation Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <Link
                to="/recruiter/my-postings"
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-600 hover:text-blue-600 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to My Postings</span>
              </Link>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                Applicants
              </h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Review candidates who applied to your posting, filter by status,
                and inspect application history.
              </p>
            </div>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={isLoading}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 transition-colors shadow-2xs self-start sm:self-auto cursor-pointer"
              title="Refresh applicants"
            >
              <RotateCw
                className={`w-4 h-4 ${isLoading ? "animate-spin text-blue-600" : ""}`}
              />
              <span>Refresh</span>
            </button>
          </div>

          {/* Job Context Card */}
          {isLoading && !job && !errorState ? (
            <div
              data-testid="job-context-skeleton"
              className="rounded-2xl bg-white border border-slate-200/80 p-6 shadow-2xs animate-pulse space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-2 flex-1 min-w-[220px]">
                  <div className="h-6 w-64 bg-slate-200 rounded-md" />
                  <div className="h-4 w-48 bg-slate-100 rounded-md" />
                </div>
                <div className="h-8 w-36 bg-slate-100 rounded-xl" />
              </div>
            </div>
          ) : job ? (
            <section
              aria-label="Job posting context"
              className="rounded-2xl bg-white border border-slate-200/80 p-6 shadow-2xs"
            >
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight truncate">
                      {job.title}
                    </h2>
                    {renderJobStatusBadge(job.status)}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs sm:text-sm text-slate-600">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      {job.workType === WorkType.LOCAL ? (
                        <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                      ) : (
                        <Globe className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span>
                        {job.workType === WorkType.LOCAL ? "Local" : "Remote"}
                      </span>
                    </span>

                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                      <DollarSign className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>{formatJobPay(job)}</span>
                    </span>

                    <span className="inline-flex items-center gap-1.5 capitalize">
                      <Briefcase className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>{job.paymentStructure} pay</span>
                    </span>
                  </div>
                </div>

                {/* Hiring capacity summary from API */}
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-2.5 text-xs sm:text-sm">
                    <span className="text-slate-500">Workers needed: </span>
                    <strong className="text-slate-900">
                      {job.workersNeeded}
                    </strong>
                  </div>
                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 px-4 py-2.5 text-xs sm:text-sm">
                    <span className="text-emerald-700">Accepted: </span>
                    <strong className="text-emerald-900">
                      {job.acceptedCount} / {job.workersNeeded}
                    </strong>
                  </div>
                </div>
              </div>
            </section>
          ) : null}

          {/* Error State */}
          {errorState && (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50/80 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 shadow-2xs"
            >
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-rose-900">
                  <p className="font-semibold">Unable to load applicants</p>
                  <p className="mt-0.5 text-rose-700">{errorState.message}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Link
                  to="/recruiter/my-postings"
                  className="px-3.5 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-800 text-xs font-semibold transition-colors"
                >
                  My Postings
                </Link>
                {errorState.status !== 403 && errorState.status !== 404 && (
                  <button
                    type="button"
                    onClick={handleRefresh}
                    className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Retry
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Main Applicants Panel (hidden only if initial load failed hard with 403/404/no data) */}
          {!isInitialLoadError && (
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
              {/* Status Filter Tabs (Real counts from API summary) */}
              <div
                role="tablist"
                aria-label="Filter applicants by status"
                className="px-6 pt-4 border-b border-slate-200 flex items-center gap-6 overflow-x-auto scrollbar-none"
              >
                {APPLICATION_STATUS_TABS.map((tab) => {
                  const isActive =
                    tab.id === "all"
                      ? selectedStatus === undefined
                      : selectedStatus === tab.id;
                  const count = tab.getCount(summary);

                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => handleStatusChange(tab.id)}
                      className={`inline-flex items-center gap-2 pb-3.5 pt-1 border-b-2 font-medium text-sm transition-all whitespace-nowrap cursor-pointer ${
                        isActive
                          ? "border-blue-600 text-blue-600 font-semibold"
                          : "border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300"
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`inline-flex items-center justify-center px-2 py-0.5 rounded-full text-xs font-semibold transition-colors ${
                          isActive
                            ? "bg-blue-600 text-white"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Search & Sort Toolbar */}
              <div className="p-4 sm:px-6 bg-slate-50/50 border-b border-slate-200/70 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => handleSearchChange(e.target.value)}
                    placeholder="Search by worker name or headline..."
                    aria-label="Search applicants by worker name or headline"
                    className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={() => handleSearchChange("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 rounded-md cursor-pointer"
                      aria-label="Clear search"
                      title="Clear search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <div className="relative flex-1 sm:flex-initial">
                    <select
                      value={sortBy}
                      onChange={(e) =>
                        handleSortChange(e.target.value as JobApplicationSortBy)
                      }
                      aria-label="Sort applicants"
                      className="w-full sm:w-auto text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl px-3 py-2 pr-8 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer appearance-none"
                    >
                      {SORT_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>
              </div>

              {/* Applicant Cards / Loading / Empty */}
              {isLoading ? (
                <div
                  data-testid="applicants-loading-skeleton"
                  className="p-6 space-y-4"
                >
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="rounded-2xl border border-slate-200/80 p-5 animate-pulse space-y-4"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-center gap-3.5">
                          <div className="w-11 h-11 rounded-full bg-slate-200 shrink-0" />
                          <div className="space-y-2">
                            <div className="h-4 w-40 bg-slate-200 rounded-md" />
                            <div className="h-3.5 w-56 bg-slate-100 rounded-md" />
                          </div>
                        </div>
                        <div className="h-6 w-20 bg-slate-100 rounded-full" />
                      </div>
                      <div className="h-3.5 w-3/4 bg-slate-100 rounded-md" />
                      <div className="flex gap-2">
                        <div className="h-6 w-20 bg-slate-100 rounded-lg" />
                        <div className="h-6 w-24 bg-slate-100 rounded-lg" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : items.length === 0 ? (
                <div className="p-12 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
                    <Inbox className="w-6 h-6 stroke-[1.75]" />
                  </div>
                  {hasActiveFilters ? (
                    <div className="space-y-1.5">
                      <p className="font-semibold text-slate-900 text-sm">
                        No applicants match your filters
                      </p>
                      <p className="text-xs text-slate-500 max-w-sm mx-auto">
                        Try adjusting your search term or selecting a different
                        application status.
                      </p>
                      <button
                        type="button"
                        onClick={handleClearFilters}
                        className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
                      >
                        Clear filters
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <p className="font-semibold text-slate-900 text-sm">
                        No applications yet
                      </p>
                      <p className="text-xs text-slate-500 max-w-sm mx-auto">
                        Workers who apply to this job posting will appear here
                        with their profile details and application history.
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {items.map((item) => {
                    const { worker, historySummary } = item;
                    const fullName =
                      `${worker.firstName} ${worker.lastName}`.trim() ||
                      "Worker";
                    const initials = getInitials(
                      worker.firstName,
                      worker.lastName,
                    );
                    const { canShortlist, canAccept, canReject } =
                      getEligibleActions(
                        item.status,
                        job?.status,
                        job?.acceptedCount,
                        job?.workersNeeded,
                      );

                    return (
                      <article
                        key={item.id}
                        data-testid="applicant-card"
                        className="p-6 hover:bg-slate-50/50 transition-colors space-y-4"
                      >
                        {/* Top Row: Avatar, Worker Identity, Actions & Status */}
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                          <div className="flex items-start gap-3.5 min-w-0">
                            <div
                              aria-label={`${fullName} initials`}
                              className="w-11 h-11 rounded-full bg-blue-50 text-blue-700 border border-blue-200/70 font-bold text-sm flex items-center justify-center shrink-0"
                            >
                              {initials}
                            </div>

                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-base font-bold text-slate-900 truncate">
                                  {fullName}
                                </h3>
                                {worker.isOpenToWork && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                                    <Sparkles className="w-3 h-3" />
                                    Open to work
                                  </span>
                                )}
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200/80">
                                  {formatAvailabilityStatus(
                                    worker.availabilityStatus,
                                  )}
                                </span>
                              </div>

                              {worker.headline && (
                                <p className="text-xs sm:text-sm font-medium text-slate-700">
                                  {worker.headline}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                                {worker.location && (
                                  <span className="inline-flex items-center gap-1">
                                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                    <span>{worker.location}</span>
                                  </span>
                                )}
                                {worker.yearsExperience !== null && (
                                  <span className="inline-flex items-center gap-1">
                                    <Briefcase className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                    <span>
                                      {worker.yearsExperience} yr
                                      {worker.yearsExperience === 1
                                        ? ""
                                        : "s"}{" "}
                                      experience
                                    </span>
                                  </span>
                                )}
                                <span className="inline-flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  <span>
                                    {worker.totalCompletedGigs} completed gig
                                    {worker.totalCompletedGigs === 1 ? "" : "s"}
                                  </span>
                                </span>
                                {worker.responseTimeHours !== null && (
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                    <span>
                                      ~{worker.responseTimeHours}h response
                                    </span>
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start">
                            {renderApplicationStatusBadge(item.status)}

                            {canShortlist && (
                              <button
                                type="button"
                                onClick={() => void handleShortlist(item)}
                                disabled={actionLoading !== null}
                                aria-label={`Shortlist ${fullName}`}
                                title="Shortlist applicant"
                                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                {actionLoading?.applicationId === item.id &&
                                actionLoading.action === "shortlist" ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                                ) : null}
                                <span>Shortlist</span>
                              </button>
                            )}

                            {canReject && (
                              <button
                                type="button"
                                onClick={() => void handleReject(item)}
                                disabled={actionLoading !== null}
                                aria-label={`Reject ${fullName}`}
                                title="Reject applicant"
                                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                {actionLoading?.applicationId === item.id &&
                                actionLoading.action === "reject" ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-600" />
                                ) : null}
                                <span>Reject</span>
                              </button>
                            )}

                            {canAccept && (
                              <button
                                type="button"
                                onClick={() => void handleAccept(item)}
                                disabled={actionLoading !== null}
                                aria-label={`Accept ${fullName}`}
                                title="Accept applicant"
                                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#1877f2] hover:bg-blue-700 text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                {actionLoading?.applicationId === item.id &&
                                actionLoading.action === "accept" ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                                ) : null}
                                <span>Accept</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Worker Bio */}
                        {worker.bio && (
                          <p className="text-xs sm:text-sm text-slate-600 line-clamp-2">
                            {worker.bio}
                          </p>
                        )}

                        {/* Skills */}
                        {worker.skills.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {worker.skills.map((skill) => (
                              <span
                                key={skill.id}
                                className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium border border-slate-200/70"
                              >
                                {skill.name}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Application Metadata + Compact Sanitized History Summary */}
                        <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 text-xs text-slate-600">
                          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                            {item.expectedPay !== null && (
                              <span className="inline-flex items-center gap-1.5">
                                <DollarSign className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span>
                                  Expected pay:{" "}
                                  <strong className="text-slate-900">
                                    {formatExpectedPay(
                                      item.expectedPay,
                                      job?.paymentStructure,
                                    )}
                                  </strong>
                                </span>
                              </span>
                            )}

                            {item.availableDate !== null && (
                              <span className="inline-flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span>
                                  Available from:{" "}
                                  <strong className="text-slate-900">
                                    {formatCalendarDate(item.availableDate)}
                                  </strong>
                                </span>
                              </span>
                            )}

                            <span className="inline-flex items-center gap-1.5">
                              <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>
                                Applied{" "}
                                <strong className="text-slate-800">
                                  {formatDateTime(item.appliedAt)}
                                </strong>
                              </span>
                            </span>
                          </div>

                          {historySummary && (
                            <div
                              data-testid="applicant-history-summary"
                              className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/70 text-[11px] sm:text-xs text-slate-600"
                            >
                              <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                                <History className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                {formatReasonCode(
                                  historySummary.latestReasonCode,
                                )}
                              </span>
                              <span
                                aria-hidden="true"
                                className="text-slate-300"
                              >
                                ·
                              </span>
                              <span>
                                Updated{" "}
                                {formatDateTime(historySummary.lastChangedAt)}
                              </span>
                              <span
                                aria-hidden="true"
                                className="text-slate-300"
                              >
                                ·
                              </span>
                              <span>
                                {historySummary.transitionCount}{" "}
                                {historySummary.transitionCount === 1
                                  ? "status update"
                                  : "status updates"}
                              </span>
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {/* Pagination Footer (reuses shared JobPagination component) */}
              {!isLoading && pagination.total > 0 && (
                <div className="border-t border-slate-200/70 px-4 py-1 bg-slate-50/40">
                  <JobPagination
                    pagination={pagination}
                    onPageChange={handlePageChange}
                    itemLabel="applicants"
                    ariaLabel="Applicant pagination navigation"
                  />
                </div>
              )}
            </section>
          )}
        </div>
      </main>
    </div>
  );
};

export const JobApplicants: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const jobId = id?.trim() ?? "";

  if (!jobId) {
    return (
      <div className="flex min-h-screen bg-slate-50/50 text-slate-900 antialiased font-sans">
        <RecruiterSidebar activeTab="my-postings" />
        <main className="flex-1 min-w-0 overflow-y-auto">
          <div className="max-w-7xl mx-auto px-6 py-8 sm:px-8 sm:py-10 space-y-6">
            <Link
              to="/recruiter/my-postings"
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-600 hover:text-blue-600 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to My Postings</span>
            </Link>
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50/80 p-5 flex items-start gap-3 shadow-2xs"
            >
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm text-rose-900">
                <p className="font-semibold">Unable to load applicants</p>
                <p className="mt-0.5 text-rose-700">Missing job posting ID.</p>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return <JobApplicantsView key={jobId} jobId={jobId} />;
};

export default JobApplicants;
