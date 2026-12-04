import type { Skill } from "./worker-profile";

/**
 * Supported work arrangements for job posts.
 */
export const WorkType = {
  REMOTE: "remote",
  LOCAL: "local",
} as const;

export type WorkType = (typeof WorkType)[keyof typeof WorkType];

/**
 * Supported compensation structures for job posts.
 */
export const PaymentStructure = {
  FIXED: "fixed",
  HOURLY: "hourly",
} as const;

export type PaymentStructure =
  (typeof PaymentStructure)[keyof typeof PaymentStructure];

/**
 * Lifecycle status values of a job post.
 */
export const JobStatus = {
  DRAFT: "draft",
  OPEN: "open",
  FILLED: "filled",
  PAUSED: "paused",
  CANCELLED: "cancelled",
  COMPLETED: "completed",
} as const;

export type JobStatus = (typeof JobStatus)[keyof typeof JobStatus];

/**
 * Supported status tabs for the recruiter My Postings view.
 * Matches backend RecruiterJobStatusFilter enum.
 */
export const RecruiterJobStatusFilter = {
  ALL: "all",
  ACTIVE: "active",
  DRAFT: "draft",
  PAUSED: "paused",
  CLOSED: "closed",
} as const;

export type RecruiterJobStatusFilter =
  (typeof RecruiterJobStatusFilter)[keyof typeof RecruiterJobStatusFilter];

/**
 * Global summary metrics across all job postings owned by the recruiter.
 * Matches backend RecruiterJobPostsSummaryDto.
 */
export interface RecruiterJobPostsSummary {
  total: number;
  active: number;
  draft: number;
  paused: number;
  closed: number;
  activeLocal: number;
  activeRemote: number;
}

/**
 * Query parameters for fetching recruiter job postings.
 * Matches backend GetRecruiterJobsQueryDto.
 */
export interface GetRecruiterJobsQuery {
  status?: RecruiterJobStatusFilter;
}

/**
 * Complete response contract for GET /recruiter/jobs.
 * Matches backend GetRecruiterJobPostsResponseDto.
 */
export interface GetRecruiterJobPostsResponse {
  summary: RecruiterJobPostsSummary;
  items: JobPost[];
}

/**
 * Job category entity returned by the public category endpoint.
 */
export interface JobCategory {
  id: string;
  name: string;
  description: string | null;
}

/**
 * Request payload for creating a draft job post.
 * Matches backend CreateDraftJobPostInputDto.
 */
export interface CreateDraftJobPostPayload {
  categoryId: string;
  title: string;
  description: string;
  workType: WorkType;
  paymentStructure: PaymentStructure;
  skillIds?: string[];
  workersNeeded?: number;
  startDate?: string | null;
  estimatedDuration?: string | null;
  shiftDuration?: string | null;
  jobLocation?: string | null;
  jobLocationLat?: number | null;
  jobLocationLng?: number | null;
  budgetAmount?: number | null;
  hourlyRate?: number | null;
}

/**
 * Request payload for updating an existing job post.
 * Matches backend UpdateJobPostInputDto.
 */
export interface UpdateJobPostPayload {
  categoryId: string;
  title: string;
  description: string;
  workType: WorkType;
  paymentStructure: PaymentStructure;
  skillIds?: string[];
  workersNeeded?: number;
  startDate?: string | null;
  estimatedDuration?: string | null;
  shiftDuration?: string | null;
  jobLocation?: string | null;
  jobLocationLat?: number | null;
  jobLocationLng?: number | null;
  budgetAmount?: number | null;
  hourlyRate?: number | null;
}

/**
 * Complete Job Post entity returned by the backend Job Posting endpoints.
 * Matches backend JobPostResponseDto.
 */
export interface JobPost {
  id: string;
  recruiterId: string;
  categoryId: string;
  title: string;
  description: string;
  workType: WorkType;
  workersNeeded: number;
  startDate: string | null;
  estimatedDuration: string | null;
  shiftDuration: string | null;
  jobLocation: string | null;
  jobLocationLat: number | null;
  jobLocationLng: number | null;
  paymentStructure: PaymentStructure;
  budgetAmount: number | null;
  hourlyRate: number | null;
  hourlyRateMin: number | null;
  hourlyRateMax: number | null;
  status: JobStatus;
  isBoosted: boolean;
  boostExpiresAt: string | null;
  adminReviewStatus: string;
  adminNotes: string | null;
  createdAt: string;
  updatedAt: string;
  category?: JobCategory;
  skills?: Skill[];
}

/**
 * Sorting options for worker job discovery.
 * Matches backend JobSortBy enum.
 */
export const JobSortBy = {
  RECENT: "recent",
  PAY_HIGH: "pay_high",
  PAY_LOW: "pay_low",
} as const;

export type JobSortBy = (typeof JobSortBy)[keyof typeof JobSortBy];

/**
 * Query parameters for worker job discovery.
 * Matches backend FindJobsQueryDto.
 */
export interface FindJobsQuery {
  search?: string;
  categoryId?: string;
  workType?: WorkType;
  location?: string;
  paymentStructure?: PaymentStructure;
  minPay?: number;
  maxPay?: number;
  skillIds?: string[];
  sortBy?: JobSortBy;
  page?: number;
  limit?: number;
}

/**
 * Public recruiter company information returned with a job post.
 * Matches backend JobDiscoveryCompanyDto.
 */
export interface JobDiscoveryCompany {
  id: string | null;
  name: string;
  logoUrl: string | null;
}

/**
 * Category information returned with a discovery job post.
 * Matches backend JobCategoryResponseDto.
 */
export interface JobDiscoveryCategory {
  id: string;
  name: string;
  description: string | null;
}

/**
 * Skill tag returned with a discovery job post.
 * Matches backend SkillResponseDto.
 */
export interface JobDiscoverySkill {
  id: string;
  name: string;
}

/**
 * Worker discovery job post item returned in search/listing results.
 * Matches backend JobDiscoveryItemDto.
 */
export interface JobDiscoveryItem {
  id: string;
  categoryId: string;
  title: string;
  description: string;
  workType: WorkType;
  workersNeeded: number;
  startDate: string | null;
  estimatedDuration: string | null;
  shiftDuration: string | null;
  jobLocation: string | null;
  jobLocationLat: number | null;
  jobLocationLng: number | null;
  paymentStructure: PaymentStructure;
  budgetAmount: number | null;
  hourlyRate: number | null;
  status: JobStatus;
  createdAt: string;
  category?: JobDiscoveryCategory;
  skills?: JobDiscoverySkill[];
  company?: JobDiscoveryCompany | null;
}

/**
 * Standard pagination metadata returned with discovery results.
 * Matches backend PaginationMetadataDto.
 */
export interface PaginationMetadata {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/**
 * Complete response contract for GET /worker/jobs.
 * Matches backend FindJobsResponseDto.
 */
export interface FindJobsResponse {
  items: JobDiscoveryItem[];
  pagination: PaginationMetadata;
}

/**
 * Detailed company information returned in worker job details view.
 * Matches backend WorkerJobDetailsCompanyDto.
 */
export interface WorkerJobDetailsCompany {
  id: string | null;
  name: string;
  logoUrl: string | null;
  about: string | null;
  industry: string | null;
  website: string | null;
  headquartersLocation: string | null;
}

/**
 * Public recruiter profile information returned in worker job details view.
 * Excludes all private contact details, password hashes, and internal identifiers.
 * Matches backend WorkerJobDetailsRecruiterDto.
 */
export interface WorkerJobDetailsRecruiter {
  name: string;
  roleTitle: string | null;
  avatarUrl: string | null;
  location: string | null;
  bio: string | null;
  yearsExperience: number | null;
}

/**
 * Complete single job post details response for authenticated worker.
 * Matches backend WorkerJobDetailsResponseDto from GET /worker/jobs/:id.
 */
export interface WorkerJobDetails {
  id: string;
  categoryId: string;
  title: string;
  description: string;
  workType: WorkType;
  workersNeeded: number;
  startDate: string | null;
  estimatedDuration: string | null;
  shiftDuration: string | null;
  jobLocation: string | null;
  jobLocationLat: number | null;
  jobLocationLng: number | null;
  paymentStructure: PaymentStructure;
  budgetAmount: number | null;
  hourlyRate: number | null;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
  category?: JobDiscoveryCategory;
  skills?: JobDiscoverySkill[];
  company?: WorkerJobDetailsCompany | null;
  recruiter?: WorkerJobDetailsRecruiter | null;
}

/**
 * Input payload for reporting a job post.
 * Matches backend multipart fields on POST /worker/jobs/:id/report.
 */
export interface ReportJobInput {
  description: string;
  evidence?: File | null;
}

/**
 * Successful response returned when a report is created.
 * Matches backend ReportJobResponseDto.
 */
export interface ReportJobResponse {
  id: string;
  displayId: string;
  jobPostId: string;
  status: string;
  createdAt: string;
}

/**
 * Job application lifecycle statuses supported by the backend.
 * Uses database lowercase string values.
 */
export const JobApplicationStatus = {
  PENDING: "pending",
  SHORTLISTED: "shortlisted",
  ACCEPTED: "accepted",
  REJECTED: "rejected",
  WITHDRAWN: "withdrawn",
} as const;

export type JobApplicationStatus =
  (typeof JobApplicationStatus)[keyof typeof JobApplicationStatus];

/**
 * Optional application fields submitted by a worker on POST /worker/jobs/:id/apply.
 * Matches backend ApplyJobInputDto (does not include workerId or status).
 */
export interface ApplyJobPayload {
  expectedPay?: number | null;
  availableDate?: string | null;
  timezoneOffsetMinutes?: number | null;
}

/**
 * Successful application response returned by POST /worker/jobs/:id/apply.
 * Matches backend JobApplicationResponseDto without exposing internal worker identifiers.
 */
export interface JobApplicationResponse {
  id: string;
  jobPostId: string;
  status: JobApplicationStatus;
  expectedPay: number | null;
  availableDate: string | null;
  appliedAt: string;
  updatedAt: string;
}

/**
 * Sorting options for recruiter applicant retrieval.
 * Matches backend JobApplicationSortBy enum.
 */
export const JobApplicationSortBy = {
  RECENT: "recent",
  OLDEST: "oldest",
  EXPECTED_PAY_ASC: "expected_pay_asc",
  EXPECTED_PAY_DESC: "expected_pay_desc",
  AVAILABLE_DATE_ASC: "available_date_asc",
} as const;

export type JobApplicationSortBy =
  (typeof JobApplicationSortBy)[keyof typeof JobApplicationSortBy];

/**
 * Reason codes emitted in sanitized application status history summaries.
 * Matches backend JobApplicationReasonCode enum.
 */
export const JobApplicationReasonCode = {
  APPLICATION_SUBMITTED: "application_submitted",
  RECRUITER_SHORTLISTED: "recruiter_shortlisted",
  RECRUITER_ACCEPTED: "recruiter_accepted",
  RECRUITER_REJECTED: "recruiter_rejected",
  JOB_FILLED: "job_filled",
  SCHEDULE_CONFLICT: "schedule_conflict",
  LEGACY_BASELINE: "legacy_baseline",
} as const;

export type JobApplicationReasonCode =
  | (typeof JobApplicationReasonCode)[keyof typeof JobApplicationReasonCode]
  | (string & {});

/**
 * Query parameters for GET /recruiter/jobs/:id/applications.
 * Matches backend GetJobApplicationsQueryDto.
 */
export interface GetJobApplicationsQuery {
  status?: JobApplicationStatus;
  search?: string;
  page?: number;
  limit?: number;
  sortBy?: JobApplicationSortBy;
}

/**
 * Job context summary returned alongside applicants.
 * Matches backend JobApplicationJobInfoDto.
 */
export interface JobApplicationJobInfo {
  id: string;
  title: string;
  status: JobStatus;
  workersNeeded: number;
  workType: WorkType;
  paymentStructure: PaymentStructure;
  budgetAmount: number | null;
  hourlyRate: number | null;
  acceptedCount: number;
}

/**
 * Real per-status applicant counts for a job post.
 * Matches backend JobApplicationsSummaryDto.
 */
export interface JobApplicationsSummary {
  total: number;
  pending: number;
  shortlisted: number;
  accepted: number;
  rejected: number;
  withdrawn: number;
}

/**
 * Applicant skill tag returned in recruiter applicant retrieval.
 * Matches backend ApplicantSkillDto.
 */
export interface ApplicantSkill {
  id: string;
  name: string;
  skillType: string;
}

/**
 * Sanitized worker profile information shown to the owning recruiter.
 * Matches backend ApplicantWorkerDto (excludes private contact fields and raw avatar URLs).
 */
export interface ApplicantWorker {
  id: string;
  firstName: string;
  lastName: string;
  location: string | null;
  bio: string | null;
  headline: string | null;
  yearsExperience: number | null;
  responseTimeHours: number | null;
  availabilityStatus: string;
  isOpenToWork: boolean;
  totalCompletedGigs: number;
  hasAvatar: boolean;
  skills: ApplicantSkill[];
}

/**
 * Sanitized status-history summary returned per application.
 * Matches backend ApplicationHistorySummaryDto (excludes internal actor IDs and raw metadata).
 */
export interface ApplicationHistorySummary {
  lastChangedAt: string;
  latestReasonCode: JobApplicationReasonCode;
  transitionCount: number;
}

/**
 * Single applicant entry returned by GET /recruiter/jobs/:id/applications.
 * Matches backend RecruiterJobApplicationItemDto.
 */
export interface RecruiterJobApplicationItem {
  id: string;
  jobPostId: string;
  status: JobApplicationStatus;
  expectedPay: number | null;
  availableDate: string | null;
  appliedAt: string;
  updatedAt: string;
  worker: ApplicantWorker;
  historySummary: ApplicationHistorySummary | null;
}

/**
 * Complete response contract for GET /recruiter/jobs/:id/applications.
 * Matches backend GetJobApplicationsResponseDto.
 */
export interface GetJobApplicationsResponse {
  job: JobApplicationJobInfo;
  summary: JobApplicationsSummary;
  items: RecruiterJobApplicationItem[];
  pagination: PaginationMetadata;
}

/**
 * Request payload for updating an applicant's status (shortlist, accept, reject).
 * Matches backend UpdateJobApplicationStatusInputDto.
 */
export interface UpdateJobApplicationStatusPayload {
  reasonNote?: string;
}

/**
 * Response returned when shortlisting or rejecting an applicant.
 * Matches backend JobApplicationStatusActionResponseDto.
 */
export interface JobApplicationStatusActionResponse {
  applicationId: string;
  jobPostId: string;
  status: JobApplicationStatus;
  jobStatus: JobStatus;
  updatedAt: string;
}

/**
 * Response returned when accepting an applicant, including capacity and auto-rejection metrics.
 * Matches backend AcceptJobApplicationResponseDto.
 */
export interface AcceptJobApplicationResponse {
  applicationId: string;
  jobPostId: string;
  status: JobApplicationStatus;
  jobStatus: JobStatus;
  workersNeeded: number;
  acceptedCount: number;
  jobFilled: boolean;
  autoRejectedCount: number;
  updatedAt: string;
}
