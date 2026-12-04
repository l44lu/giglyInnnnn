import React, {
  createContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import axios from "axios";
import api, { onAuthFailure } from "@/lib/api";
import { resetAvatarVersion as resetWorkerAvatarVersion } from "@/lib/worker-api";
import {
  resetAvatarVersion as resetRecruiterAvatarVersion,
  resetLogoVersion as resetRecruiterLogoVersion,
} from "@/lib/recruiter-api";
import type { User, AuthContextType } from "@/types/auth";

const rotateAllSessionVersions = (): void => {
  resetWorkerAvatarVersion();
  resetRecruiterAvatarVersion();
  resetRecruiterLogoVersion();
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const currentUserRef = useRef<User | null>(null);
  const authGenerationRef = useRef<number>(0);
  const loginGenerationRef = useRef<number>(0);

  const updateAuthenticatedUser = useCallback((nextUser: User | null) => {
    currentUserRef.current = nextUser;
    setUser(nextUser);
  }, []);

  // Subscribe to Axios auth failure events (e.g. refresh failure or session expiry)
  useEffect(() => {
    const unsubAuth = onAuthFailure(() => {
      // Invalidate any in-flight hydration requests immediately
      authGenerationRef.current++;
      if (currentUserRef.current !== null) {
        updateAuthenticatedUser(null);
        rotateAllSessionVersions();
      }
      setIsLoading(false);
    });

    return () => {
      unsubAuth();
    };
  }, [updateAuthenticatedUser]);

  // Hydrate user profile from backend /auth/me via browser HttpOnly access_token cookie
  const refreshUser = useCallback(async (): Promise<User | null> => {
    const requestGen = authGenerationRef.current;
    try {
      const response = await api.get<User>("/auth/me");
      // Discard stale responses if a newer auth transition occurred
      if (requestGen !== authGenerationRef.current) {
        return null;
      }
      updateAuthenticatedUser(response.data);
      return response.data;
    } catch (error: unknown) {
      // Discard stale responses if a newer auth transition occurred
      if (requestGen !== authGenerationRef.current) {
        return null;
      }

      // Only confirmed authentication failures (401) clear session.
      // Do NOT clear user on authorization failure (403), network errors, timeouts, or 5xx server errors.
      const isConfirmedAuthFailure =
        axios.isAxiosError(error) && error.response?.status === 401;

      if (isConfirmedAuthFailure && currentUserRef.current !== null) {
        updateAuthenticatedUser(null);
        rotateAllSessionVersions();
      }
      return null;
    }
  }, [updateAuthenticatedUser]);

  // Initialize authentication on app launch
  useEffect(() => {
    let isMounted = true;
    const initializeAuth = async () => {
      const initGen = authGenerationRef.current;
      try {
        const restored = await refreshUser();
        // Only establish session and rotate if:
        // 1. Component is still mounted.
        // 2. The generation is still current (no login/logout occurred in the interim).
        // 3. An authenticated user was successfully restored.
        if (isMounted && initGen === authGenerationRef.current && restored) {
          rotateAllSessionVersions();
        }
      } finally {
        if (isMounted && initGen >= loginGenerationRef.current) {
          setIsLoading(false);
        }
      }
    };

    void initializeAuth();
    return () => {
      isMounted = false;
    };
  }, [refreshUser]);

  // Login handler: sets authenticated user state (cookies are set by backend via Set-Cookie)
  const login = useCallback(
    async (
      userOrToken?: User | string,
      maybeUser?: User,
    ): Promise<User | null> => {
      // Explicit login is a new transition: advance generation to invalidate pending hydrations
      const loginGen = ++authGenerationRef.current;
      loginGenerationRef.current = loginGen;

      const resolvedUser =
        typeof userOrToken === "object" && userOrToken !== null
          ? userOrToken
          : maybeUser;

      if (resolvedUser) {
        updateAuthenticatedUser(resolvedUser);
        rotateAllSessionVersions();
        setIsLoading(false);
        return resolvedUser;
      } else {
        try {
          const freshUser = await refreshUser();
          if (loginGen === authGenerationRef.current && freshUser) {
            rotateAllSessionVersions();
            return freshUser;
          }
          return freshUser;
        } finally {
          if (loginGen === authGenerationRef.current) {
            setIsLoading(false);
          }
        }
      }
    },
    [refreshUser, updateAuthenticatedUser],
  );

  // Logout handler: revokes backend session family, clears cookies, and resets user state
  const logout = useCallback(async () => {
    // Invalidate any pending in-flight requests immediately before network call
    authGenerationRef.current++;
    updateAuthenticatedUser(null);
    rotateAllSessionVersions();
    setIsLoading(false);

    try {
      await api.post("/auth/logout");
    } catch {
      // Silently catch network or server errors; local state clearance must always complete
    }
  }, [updateAuthenticatedUser]);

  const value = useMemo<AuthContextType>(
    () => ({
      user,
      token: null,
      role: user?.role ?? null,
      isAuthenticated: !!user,
      isLoading,
      login,
      logout,
      refreshUser,
    }),
    [user, isLoading, login, logout, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export { AuthContext };
export default AuthContext;
