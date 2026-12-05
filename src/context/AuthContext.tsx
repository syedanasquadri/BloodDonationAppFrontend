import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  ReactNode,
} from "react";
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
} from "@/lib/token-storage";
import { logoutSession } from "@/api/auth";
import { getCurrentUserProfile, type UserProfile } from "@/api/users";
import { queryClient } from "@/lib/query-client";
import { queryKeys } from "@/lib/query-keys";
import { captureException } from "@/lib/sentry";
import { subscribeToAuthInvalidation } from "./auth-events";
import { sessionCoordinator } from "./session-coordinator";
import { getRegisteredPushToken, setRegisteredPushToken } from "@/lib/push-notifications";

const isOnboardingRequired = (profile: UserProfile): boolean => {
  if (typeof profile.needsOnboarding === "boolean") {
    return profile.needsOnboarding;
  }

  return !profile.phone?.trim() || profile.bloodGroup === null;
};

// How long to wait for the profile at startup before opening the app without it.
const PROFILE_WAIT_MS = 6_000;
const PROFILE_RETRY_MS = 15_000;

interface AuthContextType {
  isAuthenticated: boolean;
  isLoading: boolean;
  needsOnboarding: boolean | null;
  /** The profile failed to load or is taking too long. */
  profileWaitOver: boolean;
  user: UserProfile | null;
  refreshUser: () => Promise<UserProfile | null>;
  setAuthUser: (profile: UserProfile) => void;
  login: (initialNeedsOnboarding?: boolean) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [needsOnboarding, setNeedsOnboarding] = useState<boolean | null>(null);
  const [profileWaitOver, setProfileWaitOver] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);

  const setAuthUser = useCallback((profile: UserProfile) => {
    setUser(profile);
    setNeedsOnboarding(isOnboardingRequired(profile));
    queryClient.setQueryData(queryKeys.profile, profile);
  }, []);

  const fetchProfile = useCallback(async (): Promise<UserProfile | null> => {
    try {
      const profile = await queryClient.fetchQuery({
        queryKey: queryKeys.profile,
        queryFn: ({ signal }) => getCurrentUserProfile(signal),
      });
      setAuthUser(profile);
      return profile;
    } catch {
      // User profile can fail silently if network is unavailable
      return null;
    }
  }, [setAuthUser]);

  useEffect(() => {
    if (!isAuthenticated) {
      setUser(null);
      setNeedsOnboarding(null);
      setProfileWaitOver(false);
      return;
    }

    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const waitTimer = setTimeout(() => setProfileWaitOver(true), PROFILE_WAIT_MS);

    const loadProfile = async () => {
      const profile = await fetchProfile();
      if (!active || profile) return;
      setProfileWaitOver(true);
      // Keep trying so onboarding is still checked once the connection is back.
      retryTimer = setTimeout(() => void loadProfile(), PROFILE_RETRY_MS);
    };
    void loadProfile();

    return () => {
      active = false;
      clearTimeout(waitTimer);
      clearTimeout(retryTimer);
    };
  }, [isAuthenticated, fetchProfile]);

  useEffect(() => {
    const unsubscribe = subscribeToAuthInvalidation(() => {
      queryClient.clear();
      setIsAuthenticated(false);
      setUser(null);
      setNeedsOnboarding(null);
    });

    const restoreSession = async () => {
      try {
        const [accessToken, refreshToken] = await Promise.all([
          getAccessToken(),
          getRefreshToken(),
        ]);
        const hasSession = Boolean(accessToken && refreshToken);

        if (!hasSession && (accessToken || refreshToken)) {
          await clearTokens();
        }

        setIsAuthenticated(hasSession);
      } catch (error) {
        console.error("Session restoration failed:", error);
        captureException(error, { area: "AuthContext.restoreSession" });
        setIsAuthenticated(false);
      } finally {
        setIsLoading(false);
      }
    };

    restoreSession();
    return () => {
      unsubscribe();
    };
  }, []);

  const logout = async () => {
    const refreshSettled = sessionCoordinator.beginLogout();
    queryClient.clear();
    setIsAuthenticated(false);
    setNeedsOnboarding(null);

    try {
      await refreshSettled;
      const refreshToken =
        sessionCoordinator.latestRefreshToken ?? (await getRefreshToken());
      if (refreshToken) {
        await logoutSession(refreshToken, getRegisteredPushToken());
      }
      setRegisteredPushToken(null);
    } catch {
      console.warn("Server logout failed; clearing the local session.");
    } finally {
      try {
        await clearTokens();
      } finally {
        sessionCoordinator.clearRefreshTokenForLogout();
        setIsAuthenticated(false);
        setNeedsOnboarding(null);
      }
    }
  };

  const login = async (initialNeedsOnboarding?: boolean) => {
    const [accessToken, refreshToken] = await Promise.all([
      getAccessToken(),
      getRefreshToken(),
    ]);

    if (!accessToken || !refreshToken) {
      setIsAuthenticated(false);
      setNeedsOnboarding(null);
      throw new Error("Authentication tokens were not persisted.");
    }

    if (typeof initialNeedsOnboarding === "boolean") {
      setNeedsOnboarding(initialNeedsOnboarding);
    }

    sessionCoordinator.activateSession();
    setIsAuthenticated(true);
  };

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        isLoading,
        needsOnboarding,
        profileWaitOver,
        user,
        refreshUser: fetchProfile,
        setAuthUser,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }

  return context;
}
