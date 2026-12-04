import axios from "axios";
import api from "./api";
import { baseURL } from "./api";
import type {
  WorkerProfileResponse,
  Skill,
  WorkerSkill,
  UpdateWorkerSkillsPayload,
} from "@/types/worker-profile";
import type { User } from "@/types/auth";
import type {
  FindJobsQuery,
  FindJobsResponse,
  WorkerJobDetails,
  ReportJobInput,
  ReportJobResponse,
  ApplyJobPayload,
  JobApplicationResponse,
} from "@/types/job";

export interface UpdateWorkerPersonalProfilePayload {
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  location?: string | null;
  bio?: string | null;
}

/**
 * Deterministically parses a full-name string into firstName and lastName.
 * Trims leading/trailing whitespace.
 * The first token becomes firstName, remaining text becomes lastName.
 * Single name yields empty string for lastName.
 */
export const parseFullName = (
  fullName: string,
): { firstName: string; lastName: string } => {
  const trimmed = fullName.trim();
  const spaceIndex = trimmed.indexOf(" ");
  if (spaceIndex === -1) {
    return {
      firstName: trimmed,
      lastName: "",
    };
  }
  return {
    firstName: trimmed.slice(0, spaceIndex),
    lastName: trimmed.slice(spaceIndex + 1).trim(),
  };
};

/**
 * Converts empty or whitespace-only field inputs to null for backend clearing,
 * or returns the trimmed string value.
 */
export const formatNullableField = (
  val: string | null | undefined,
): string | null => {
  if (val === null || val === undefined) return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
};

export interface WorkerRequestOptions {
  signal?: AbortSignal;
}

/**
 * Validates that a candidate value conforms to the minimal AbortSignal interface
 * required by Axios and standard event emitters without relying on `instanceof AbortSignal`
 * (preserving cross-realm / mock / polyfill compatibility).
 *
 * Checks that:
 * - `aborted` is a boolean.
 * - `addEventListener` is a function.
 * - `removeEventListener` is a function.
 */
export const isValidAbortSignal = (val: unknown): val is AbortSignal => {
  if (!val || typeof val !== "object") {
    return false;
  }
  return (
    "aborted" in val &&
    typeof val.aborted === "boolean" &&
    "addEventListener" in val &&
    typeof val.addEventListener === "function" &&
    "removeEventListener" in val &&
    typeof val.removeEventListener === "function"
  );
};

/**
 * Safely extracts an AbortSignal from an options object or direct signal argument.
 * Avoids realm-unsafe `instanceof AbortSignal` checks to support cross-realm,
 * polyfilled, or mock signal instances safely.
 * Invalid signals or objects lacking required event listener methods resolve to undefined.
 */
export const extractAbortSignal = (
  options?: { signal?: AbortSignal } | AbortSignal,
): AbortSignal | undefined => {
  if (!options || typeof options !== "object") return undefined;
  // Direct candidate signal
  if (isValidAbortSignal(options)) {
    return options;
  }
  // Options object with `signal` property
  if ("signal" in options && isValidAbortSignal(options.signal)) {
    return options.signal;
  }
  return undefined;
};

/**
 * Fetches the worker profile for the authenticated worker.
 * Returns null if the profile has not yet been initialized (404 Not Found).
 * Re-throws cancellation errors and other server/network failures.
 */
export const getWorkerProfile = async (
  options?: WorkerRequestOptions | AbortSignal,
): Promise<WorkerProfileResponse | null> => {
  const signal = extractAbortSignal(options);
  try {
    const response = signal
      ? await api.get<WorkerProfileResponse>("/worker/profile", { signal })
      : await api.get<WorkerProfileResponse>("/worker/profile");
    return response.data;
  } catch (error: unknown) {
    if (axios.isAxiosError(error) && error.response?.status === 404) {
      return null;
    }
    throw error;
  }
};

/**
 * Updates the worker personal profile information (name, phone, location, bio).
 * Dispatches PATCH /worker/profile/personal with HttpOnly credentials.
 * Returns the updated User record.
 */
export const updateWorkerPersonalProfile = async (
  payload: UpdateWorkerPersonalProfilePayload,
): Promise<User> => {
  const response = await api.patch<User>("/worker/profile/personal", payload);
  return response.data;
};

export interface UpdateWorkerProfilePayload {
  headline?: string | null;
  yearsExperience?: number | null;
  responseTimeHours?: number | null;
  availabilityStatus?: string;
  isOpenToWork?: boolean;
}

/**
 * Converts a string input into a non-negative integer or null.
 * Returns null if the trimmed input is empty.
 * Returns NaN if the value is not a valid non-negative integer.
 */
export const parseIntegerOrNull = (
  val: string | null | undefined,
): number | null => {
  if (val === null || val === undefined) return null;
  const trimmed = val.trim();
  if (trimmed === "") return null;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < 0) {
    return NaN;
  }
  return num;
};

/**
 * Updates the worker professional profile (headline, response time, open to work, etc.).
 * Dispatches PATCH /worker/profile with HttpOnly credentials.
 * Returns the updated WorkerProfileResponse record.
 */
export const updateWorkerProfile = async (
  payload: UpdateWorkerProfilePayload,
): Promise<WorkerProfileResponse> => {
  const response = await api.patch<WorkerProfileResponse>(
    "/worker/profile",
    payload,
  );
  return response.data;
};

/**
 * Fetches the complete curated marketplace skill catalog.
 * Dispatches GET /skills.
 * Returns an array of available catalog skills.
 * Re-throws cancellation errors and server/network failures.
 */
export const getSkillCatalog = async (
  options?: WorkerRequestOptions | AbortSignal,
): Promise<Skill[]> => {
  const signal = extractAbortSignal(options);
  const response = signal
    ? await api.get<Skill[]>("/skills", { signal })
    : await api.get<Skill[]>("/skills");
  return response.data;
};

/**
 * Fetches the authenticated worker's assigned skills.
 * Dispatches GET /worker/skills with HttpOnly credentials.
 * Returns an array of assigned worker skills (empty array if no skills assigned).
 * Re-throws cancellation errors and server/network failures.
 */
export const getWorkerSkills = async (
  options?: WorkerRequestOptions | AbortSignal,
): Promise<WorkerSkill[]> => {
  const signal = extractAbortSignal(options);
  const response = signal
    ? await api.get<WorkerSkill[]>("/worker/skills", { signal })
    : await api.get<WorkerSkill[]>("/worker/skills");
  return response.data;
};

/**
 * Atomically updates the authenticated worker's assigned skills.
 * Dispatches PUT /worker/skills with HttpOnly credentials.
 * Accepts an array of skill IDs and returns the updated worker skills.
 */
export const updateWorkerSkills = async (
  skillIds: string[],
): Promise<WorkerSkill[]> => {
  const payload: UpdateWorkerSkillsPayload = { skillIds };
  const response = await api.put<WorkerSkill[]>("/worker/skills", payload);
  return response.data;
};

const generateSessionNonce = (): string => {
  if (
    typeof crypto !== "undefined" &&
    crypto &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  if (
    typeof globalThis !== "undefined" &&
    globalThis.crypto &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }
  if (
    typeof window !== "undefined" &&
    window.crypto &&
    typeof window.crypto.randomUUID === "function"
  ) {
    return window.crypto.randomUUID();
  }
  if (
    typeof crypto !== "undefined" &&
    crypto &&
    typeof crypto.getRandomValues === "function"
  ) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  if (
    typeof globalThis !== "undefined" &&
    globalThis.crypto &&
    typeof globalThis.crypto.getRandomValues === "function"
  ) {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  if (
    typeof window !== "undefined" &&
    window.crypto &&
    typeof window.crypto.getRandomValues === "function"
  ) {
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  throw new Error(
    "Cryptographically secure random number generator is unavailable in this environment.",
  );
};

const sessionNonce = generateSessionNonce();
let sessionCounter = 0;
const generateSessionVersion = (): string => {
  sessionCounter++;
  return `${sessionNonce}-${sessionCounter}`;
};

let currentAvatarVersion: string = generateSessionVersion();

export const getAvatarVersion = <T = string>(): T =>
  currentAvatarVersion as unknown as T;

export const setAvatarVersion = (v: string | number): void => {
  currentAvatarVersion = String(v);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("gigly:avatar-version-updated", { detail: v }),
    );
  }
};

export const resetAvatarVersion = (): string => {
  const next = generateSessionVersion();
  currentAvatarVersion = next;
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("gigly:avatar-version-updated", { detail: next }),
    );
  }
  return next;
};

export const ALLOWED_AVATAR_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
];
export const MAX_AVATAR_FILE_SIZE = 2 * 1024 * 1024; // 2 MB

/**
 * Validates selected avatar file against MIME types and size constraints client-side.
 * Returns an error message string if invalid, or null if valid.
 */
export const validateAvatarFile = (file: {
  type: string;
  size: number;
}): string | null => {
  if (!ALLOWED_AVATAR_MIME_TYPES.includes(file.type)) {
    return "Unsupported file type. Please select a JPEG, PNG, or WebP image.";
  }
  if (file.size > MAX_AVATAR_FILE_SIZE) {
    return "Avatar file size exceeds the 2MB limit.";
  }
  return null;
};

/**
 * Resolves a full, credentialed avatar endpoint URL using the configured API baseURL.
 * Supports an optional version/timestamp query parameter for cache-busting.
 */
export const getAuthenticatedAvatarUrl = (
  url?: string | null,
  version?: string | number,
): string | null => {
  if (!url || typeof url !== "string" || url.trim() === "") return null;
  const trimmed = url.trim();
  const base =
    trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? trimmed
      : `${baseURL}${trimmed.startsWith("/") ? "" : "/"}${trimmed}`;
  const effectiveVersion =
    version !== undefined ? version : currentAvatarVersion;
  if (!effectiveVersion) return base;
  const separator = base.includes("?") ? "&" : "?";
  return `${base}${separator}v=${effectiveVersion}`;
};

/**
 * Uploads a profile avatar image for the authenticated worker.
 * Dispatches POST /worker/profile/avatar as multipart/form-data.
 * Field name MUST be 'file'.
 * Returns the response containing { avatarUrl: string }.
 */
export const uploadWorkerAvatar = async (
  file: File,
): Promise<{ avatarUrl: string }> => {
  const formData = new FormData();
  formData.append("file", file);
  const response = await api.post<{ avatarUrl: string }>(
    "/worker/profile/avatar",
    formData,
    {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    },
  );
  return response.data;
};

/**
 * Removes the authenticated worker's profile avatar image.
 * Dispatches DELETE /worker/profile/avatar with HttpOnly credentials.
 * The backend identity is derived from the authenticated session.
 * Returns the response containing { avatarUrl: null }.
 */
export const removeWorkerAvatar = async (): Promise<{ avatarUrl: null }> => {
  const response = await api.delete<{ avatarUrl: null }>(
    "/worker/profile/avatar",
  );
  return response.data;
};

export interface FetchBlobOptions {
  signal?: AbortSignal;
}

/**
 * Fetches the authenticated worker's profile avatar image as a Blob using the configured Axios client.
 * Inherits withCredentials: true and single-flight 401 token-refresh interceptors from api.
 * Accepts an optional avatarVersion (string or number) to bypass browser caching when updated.
 * Accepts an optional options object or AbortSignal to support request cancellation.
 * Returns the Blob on success, or null if canceled or not found (404).
 * Re-throws other unexpected server or network errors.
 */
export const fetchWorkerAvatarBlob = async (
  avatarVersion?: string | number,
  options?: FetchBlobOptions | AbortSignal,
): Promise<Blob | null> => {
  const signal = extractAbortSignal(options);
  if (avatarVersion === undefined) {
    avatarVersion = currentAvatarVersion;
  }

  try {
    const response = await api.get<Blob>("/worker/profile/avatar", {
      responseType: "blob",
      params: avatarVersion !== undefined ? { v: avatarVersion } : undefined,
      signal,
    });
    return response.data;
  } catch (error: unknown) {
    if (
      axios.isCancel(error) ||
      (error instanceof Error &&
        (error.name === "CanceledError" || error.name === "AbortError"))
    ) {
      return null;
    }
    if (axios.isAxiosError(error) && error.response?.status === 404) {
      return null;
    }
    throw error;
  }
};

/**
 * Formats and normalizes query parameters for GET /worker/jobs:
 * - Omits undefined, null, and empty string filters.
 * - Preserves valid numeric values, including 0 (e.g. minPay: 0, maxPay: 0).
 * - Preserves numeric page and limit.
 * - Serializes skillIds as a comma-separated string, avoiding Axios bracket notation ("skillIds[]").
 */
export const formatFindJobsParams = (
  query?: FindJobsQuery,
): Record<string, string | number> | undefined => {
  if (!query) return undefined;

  const params: Record<string, string | number> = {};

  if (typeof query.search === "string" && query.search.trim().length > 0) {
    params.search = query.search.trim();
  }

  if (
    typeof query.categoryId === "string" &&
    query.categoryId.trim().length > 0
  ) {
    params.categoryId = query.categoryId.trim();
  }

  if (
    query.workType &&
    typeof query.workType === "string" &&
    query.workType.trim().length > 0
  ) {
    params.workType = query.workType;
  }

  if (typeof query.location === "string" && query.location.trim().length > 0) {
    params.location = query.location.trim();
  }

  if (
    query.paymentStructure &&
    typeof query.paymentStructure === "string" &&
    query.paymentStructure.trim().length > 0
  ) {
    params.paymentStructure = query.paymentStructure;
  }

  if (typeof query.minPay === "number" && !isNaN(query.minPay)) {
    params.minPay = query.minPay;
  }

  if (typeof query.maxPay === "number" && !isNaN(query.maxPay)) {
    params.maxPay = query.maxPay;
  }

  if (Array.isArray(query.skillIds) && query.skillIds.length > 0) {
    const cleanSkills = query.skillIds
      .map((id) => (typeof id === "string" ? id.trim() : ""))
      .filter((id) => id.length > 0);
    if (cleanSkills.length > 0) {
      params.skillIds = cleanSkills.join(",");
    }
  }

  if (
    query.sortBy &&
    typeof query.sortBy === "string" &&
    query.sortBy.trim().length > 0
  ) {
    params.sortBy = query.sortBy;
  }

  if (typeof query.page === "number" && !isNaN(query.page)) {
    params.page = query.page;
  }

  if (typeof query.limit === "number" && !isNaN(query.limit)) {
    params.limit = query.limit;
  }

  return Object.keys(params).length > 0 ? params : undefined;
};

/**
 * Fetches open jobs for worker job discovery with filtering, search, and pagination.
 * Dispatches GET /worker/jobs with HttpOnly credentials.
 * Automatically unwrapped by the api response interceptor.
 */
export const findOpenJobs = async (
  query?: FindJobsQuery,
): Promise<FindJobsResponse> => {
  const params = formatFindJobsParams(query);
  const response = await api.get<FindJobsResponse>("/worker/jobs", {
    ...(params ? { params } : {}),
  });
  return response.data;
};

/**
 * Fetches the full public details of a single open job post for worker discovery.
 * Dispatches GET /worker/jobs/:id with HttpOnly credentials.
 * Automatically unwrapped by the api response interceptor.
 */
export const getWorkerJobDetails = async (
  id: string,
): Promise<WorkerJobDetails> => {
  const cleanId = id.trim();
  const response = await api.get<WorkerJobDetails>(
    `/worker/jobs/${encodeURIComponent(cleanId)}`,
  );
  return response.data;
};

export const ALLOWED_REPORT_EVIDENCE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
];

export const ALLOWED_REPORT_EVIDENCE_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".pdf",
];

export const MAX_REPORT_EVIDENCE_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
export const MAX_REPORT_DESCRIPTION_LENGTH = 500;

/**
 * Validates selected report evidence file against MIME types, file extensions, and size constraints.
 * Returns an error message string if invalid, or null if valid.
 */
export const validateReportEvidenceFile = (file: {
  name?: string;
  type?: string;
  size: number;
}): string | null => {
  if (file.size > MAX_REPORT_EVIDENCE_FILE_SIZE) {
    return "Evidence file exceeds the 5MB upload limit.";
  }
  const typeMatches = Boolean(
    file.type &&
    ALLOWED_REPORT_EVIDENCE_MIME_TYPES.includes(file.type.toLowerCase()),
  );
  const extMatches = Boolean(
    file.name &&
    ALLOWED_REPORT_EVIDENCE_EXTENSIONS.some((ext) =>
      file.name!.toLowerCase().endsWith(ext),
    ),
  );
  if (!typeMatches && !extMatches) {
    return "Unsupported file type. Please upload a JPEG, PNG, WebP, or PDF file.";
  }
  return null;
};

/**
 * Submits a report for a specific job post with an issue description and optional evidence file.
 * Dispatches POST /worker/jobs/:id/report as multipart/form-data.
 * Content-Type is left undefined so Axios and browser construct boundary automatically.
 * Automatically unwrapped by api response interceptor.
 */
export const reportJob = async (
  jobId: string,
  input: ReportJobInput,
): Promise<ReportJobResponse> => {
  const cleanId = jobId.trim();
  const formData = new FormData();
  formData.append("description", input.description.trim());
  if (input.evidence) {
    formData.append("evidence", input.evidence);
  }

  const response = await api.post<ReportJobResponse>(
    `/worker/jobs/${encodeURIComponent(cleanId)}/report`,
    formData,
    {
      headers: {
        "Content-Type": undefined,
      },
    },
  );
  return response.data;
};

/**
 * Maximum allowed expected pay amount matching backend DECIMAL(10, 2) constraint.
 */
export const MAX_EXPECTED_PAY = 99999999.99;

/**
 * Valid IANA UTC offset bounds in minutes matching Date.prototype.getTimezoneOffset():
 * -840 (UTC+14:00) to +720 (UTC-12:00).
 */
export const MIN_TIMEZONE_OFFSET_MINUTES = -840;
export const MAX_TIMEZONE_OFFSET_MINUTES = 720;

/**
 * Returns the calendar date string in YYYY-MM-DD format for the given instant
 * and client timezone offset (defaults to browser local timezone via getTimezoneOffset()).
 * Matches backend getTodayDateUtcForOffset semantics without UTC-day shift bugs.
 */
export const getTodayDateString = (
  now: Date = new Date(),
  timezoneOffsetMinutes: number = now.getTimezoneOffset(),
): string => {
  const shifted = new Date(now.getTime() - timezoneOffsetMinutes * 60_000);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/**
 * Validates the optional expected pay input string.
 * Returns a parsed numeric value when provided, or null error when blank/valid.
 */
export const validateExpectedPay = (
  rawValue: string,
): { value?: number; error: string | null } => {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return { error: null };
  }

  if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed)) {
    return { error: "Expected pay must be a valid number." };
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return { error: "Expected pay must be a valid number." };
  }

  if (parsed <= 0) {
    return { error: "Expected pay must be greater than 0." };
  }

  const [, fraction = ""] = trimmed.split(".");
  if (fraction.length > 2) {
    return { error: "Expected pay can have at most 2 decimal places." };
  }

  if (parsed > MAX_EXPECTED_PAY) {
    return { error: "Expected pay cannot exceed $99,999,999.99." };
  }

  return { value: parsed, error: null };
};

/**
 * Validates the optional available date string (YYYY-MM-DD, today or future).
 * Uses UTC calendar round-trip verification and lexicographical string comparison
 * to avoid timezone off-by-one bugs.
 */
export const validateAvailableDate = (
  rawValue: string,
  todayString: string = getTodayDateString(),
): string | null => {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return null;
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return "Available date must be in YYYY-MM-DD format.";
  }

  const [yearStr, monthStr, dayStr] = trimmed.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  const parsedUtc = new Date(Date.UTC(year, month - 1, day));
  if (
    parsedUtc.getUTCFullYear() !== year ||
    parsedUtc.getUTCMonth() !== month - 1 ||
    parsedUtc.getUTCDate() !== day
  ) {
    return "Please enter a valid calendar date.";
  }

  if (trimmed < todayString) {
    return "Available date cannot be in the past.";
  }

  return null;
};

/**
 * Submits a worker job application to POST /worker/jobs/:id/apply.
 * Supports optional expectedPay and availableDate fields; never sends workerId or status.
 */
export const applyForJob = async (
  jobId: string,
  payload?: ApplyJobPayload,
): Promise<JobApplicationResponse> => {
  const cleanId = jobId.trim();
  const requestBody: ApplyJobPayload = {};

  if (payload?.expectedPay !== undefined) {
    requestBody.expectedPay = payload.expectedPay;
  }
  if (payload?.availableDate !== undefined) {
    requestBody.availableDate = payload.availableDate;
  }
  if (
    typeof requestBody.availableDate === "string" ||
    payload?.timezoneOffsetMinutes !== undefined
  ) {
    requestBody.timezoneOffsetMinutes =
      payload?.timezoneOffsetMinutes !== undefined
        ? payload.timezoneOffsetMinutes
        : new Date().getTimezoneOffset();
  }

  const response = await api.post<JobApplicationResponse>(
    `/worker/jobs/${encodeURIComponent(cleanId)}/apply`,
    requestBody,
  );
  return response.data;
};
