import axios from "axios";
import api from "./api";
import { baseURL } from "./api";
import type {
  RecruiterProfileResponse,
  UpdateRecruiterProfilePayload,
  UpdateRecruiterPersonalProfilePayload,
  Company,
  UpdateCompanyPayload,
} from "@/types/recruiter-profile";
import type { User } from "@/types/auth";

export {
  parseFullName,
  formatNullableField,
  parseIntegerOrNull,
} from "./worker-api";

export interface RecruiterRequestOptions {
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
 * Fetches the recruiter profile for the authenticated recruiter.
 * Returns null if the profile has not yet been initialized (404 Not Found).
 * Re-throws cancellation errors and other server/network failures.
 */
export const getRecruiterProfile = async (
  options?: RecruiterRequestOptions | AbortSignal,
): Promise<RecruiterProfileResponse | null> => {
  const signal = extractAbortSignal(options);
  try {
    const response = signal
      ? await api.get<RecruiterProfileResponse>("/recruiter/profile", {
          signal,
        })
      : await api.get<RecruiterProfileResponse>("/recruiter/profile");
    return response.data;
  } catch (error: unknown) {
    if (axios.isAxiosError(error) && error.response?.status === 404) {
      return null;
    }
    throw error;
  }
};

/**
 * Updates the recruiter personal profile information (name, phone, location, bio).
 * Dispatches PATCH /recruiter/profile/personal with HttpOnly credentials.
 * Returns the updated User record.
 */
export const updateRecruiterPersonalProfile = async (
  payload: UpdateRecruiterPersonalProfilePayload,
): Promise<User> => {
  const response = await api.patch<User>(
    "/recruiter/profile/personal",
    payload,
  );
  return response.data;
};

/**
 * Updates the recruiter professional profile (roleTitle, yearsExperience, companyId).
 * Dispatches PATCH /recruiter/profile with HttpOnly credentials.
 * Returns the updated RecruiterProfileResponse record.
 */
export const updateRecruiterProfile = async (
  payload: UpdateRecruiterProfilePayload,
): Promise<RecruiterProfileResponse> => {
  const response = await api.patch<RecruiterProfileResponse>(
    "/recruiter/profile",
    payload,
  );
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

const sessionAvatarNonce = generateSessionNonce();
let sessionAvatarCounter = 0;
const generateSessionAvatarVersion = (): string => {
  sessionAvatarCounter++;
  return `${sessionAvatarNonce}-${sessionAvatarCounter}`;
};

let currentAvatarVersion: string = generateSessionAvatarVersion();

export const getAvatarVersion = <T = string>(): T =>
  currentAvatarVersion as unknown as T;

export const setAvatarVersion = (v: string | number): void => {
  currentAvatarVersion = String(v);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("gigly:recruiter-avatar-version-updated", { detail: v }),
    );
  }
};

export const resetAvatarVersion = (): string => {
  const next = generateSessionAvatarVersion();
  currentAvatarVersion = next;
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("gigly:recruiter-avatar-version-updated", {
        detail: next,
      }),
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
 * Uploads a profile avatar image for the authenticated recruiter.
 * Dispatches POST /recruiter/profile/avatar as multipart/form-data.
 * Field name MUST be 'file'.
 * Returns the response containing { avatarUrl: string }.
 */
export const uploadRecruiterAvatar = async (
  file: File,
): Promise<{ avatarUrl: string }> => {
  const formData = new FormData();
  formData.append("file", file);
  const response = await api.post<{ avatarUrl: string }>(
    "/recruiter/profile/avatar",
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
 * Removes the profile avatar for the authenticated recruiter.
 * Dispatches DELETE /recruiter/profile/avatar with HttpOnly credentials.
 * Returns the response containing { avatarUrl: null }.
 */
export const removeRecruiterAvatar = async (): Promise<{ avatarUrl: null }> => {
  const response = await api.delete<{ avatarUrl: null }>(
    "/recruiter/profile/avatar",
  );
  return response.data;
};

export interface FetchBlobOptions {
  signal?: AbortSignal;
}

/**
 * Fetches the authenticated recruiter's profile avatar image as a Blob using the configured Axios client.
 * Inherits withCredentials: true and single-flight 401 token-refresh interceptors from api.
 * Accepts an optional avatarVersion (string or number) to bypass browser caching when updated.
 * Accepts an optional options object or AbortSignal to support request cancellation.
 * Returns the Blob on success, or null if canceled or not found (404).
 * Re-throws other unexpected server or network errors.
 */
export const fetchRecruiterAvatarBlob = async (
  avatarVersion?: string | number,
  options?: FetchBlobOptions | AbortSignal,
): Promise<Blob | null> => {
  const signal = extractAbortSignal(options);
  if (avatarVersion === undefined) {
    avatarVersion = currentAvatarVersion;
  }

  try {
    const response = await api.get<Blob>("/recruiter/profile/avatar", {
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
 * Fetches the company profile for the authenticated recruiter.
 * Returns null if no company profile is configured yet (404 Not Found).
 * Re-throws cancellation errors and other server/network failures.
 */
export const getRecruiterCompany = async (
  options?: RecruiterRequestOptions | AbortSignal,
): Promise<Company | null> => {
  const signal = extractAbortSignal(options);
  try {
    const response = signal
      ? await api.get<Company>("/recruiter/company", { signal })
      : await api.get<Company>("/recruiter/company");
    return response.data;
  } catch (error: unknown) {
    if (axios.isAxiosError(error) && error.response?.status === 404) {
      return null;
    }
    throw error;
  }
};

/**
 * Updates or creates the company profile for the authenticated recruiter.
 * Dispatches PATCH /recruiter/company with HttpOnly credentials.
 * Returns the updated/created Company record.
 */
export const updateRecruiterCompany = async (
  payload: UpdateCompanyPayload,
): Promise<Company> => {
  const response = await api.patch<Company>("/recruiter/company", payload);
  return response.data;
};

const sessionLogoNonce = generateSessionNonce();
let sessionLogoCounter = 0;
const generateSessionLogoVersion = (): string => {
  sessionLogoCounter++;
  return `${sessionLogoNonce}-${sessionLogoCounter}`;
};

let currentLogoVersion: string = generateSessionLogoVersion();

export const getLogoVersion = <T = string>(): T =>
  currentLogoVersion as unknown as T;

export const setLogoVersion = (v: string | number): void => {
  currentLogoVersion = String(v);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("gigly:recruiter-company-logo-version-updated", {
        detail: v,
      }),
    );
  }
};

export const resetLogoVersion = (): string => {
  const next = generateSessionLogoVersion();
  currentLogoVersion = next;
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("gigly:recruiter-company-logo-version-updated", {
        detail: next,
      }),
    );
  }
  return next;
};

export const ALLOWED_LOGO_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
];
export const MAX_LOGO_FILE_SIZE = 2 * 1024 * 1024; // 2 MB

/**
 * Validates selected logo file against MIME types and size constraints client-side.
 * Returns an error message string if invalid, or null if valid.
 */
export const validateLogoFile = (file: {
  type: string;
  size: number;
}): string | null => {
  if (!ALLOWED_LOGO_MIME_TYPES.includes(file.type)) {
    return "Unsupported file type. Please select a JPEG, PNG, or WebP image.";
  }
  if (file.size > MAX_LOGO_FILE_SIZE) {
    return "Company logo file size exceeds the 2MB limit.";
  }
  return null;
};

/**
 * Uploads a company logo image for the authenticated recruiter's company.
 * Dispatches POST /recruiter/company/logo as multipart/form-data.
 * Field name MUST be 'file'.
 * Returns the response containing { logoUrl: string }.
 */
export const uploadRecruiterCompanyLogo = async (
  file: File,
): Promise<{ logoUrl: string }> => {
  const formData = new FormData();
  formData.append("file", file);
  const response = await api.post<{ logoUrl: string }>(
    "/recruiter/company/logo",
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
 * Removes the company logo for the authenticated recruiter's associated company.
 * Dispatches DELETE /recruiter/company/logo with HttpOnly credentials.
 * Returns the response containing { logoUrl: null }.
 */
export const removeRecruiterCompanyLogo = async (): Promise<{
  logoUrl: null;
}> => {
  const response = await api.delete<{ logoUrl: null }>(
    "/recruiter/company/logo",
  );
  return response.data;
};

/**
 * Fetches the authenticated recruiter's company logo image as a Blob using the configured Axios client.
 * Accepts an optional logoVersion (string or number) to bypass browser caching when updated.
 * Accepts an optional options object or AbortSignal to support request cancellation.
 * Returns the Blob on success, or null if canceled or not found (404).
 */
export const fetchRecruiterCompanyLogoBlob = async (
  logoVersion?: string | number,
  options?: FetchBlobOptions | AbortSignal,
): Promise<Blob | null> => {
  const signal = extractAbortSignal(options);
  if (logoVersion === undefined) {
    logoVersion = currentLogoVersion;
  }

  try {
    const response = await api.get<Blob>("/recruiter/company/logo", {
      responseType: "blob",
      params: logoVersion !== undefined ? { v: logoVersion } : undefined,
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
