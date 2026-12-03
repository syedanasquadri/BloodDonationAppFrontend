import { isAxiosError } from "axios";
import { AppState, Platform, type AppStateStatus } from "react-native";
import { QueryClient, focusManager } from "@tanstack/react-query";

const shouldRetryRequest = (failureCount: number, error: unknown): boolean => {
  if (isAxiosError(error)) {
    const status = error.response?.status;
    if (status !== undefined && status >= 400 && status < 500) {
      return false;
    }
  }

  return failureCount < 2;
};

/**
 * Shared TanStack Query client configured for React Native lifecycle and API retries.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: shouldRetryRequest,
    },
    mutations: {
      retry: false,
    },
  },
});

let appFocusSubscribed = false;

/**
 * Connects React Native AppState to TanStack Query's focusManager so stale queries refetch on resume.
 */
export const subscribeAppFocusManager = (): (() => void) => {
  if (Platform.OS === "web" || appFocusSubscribed) {
    return () => {};
  }

  appFocusSubscribed = true;
  const subscription = AppState.addEventListener(
    "change",
    (status: AppStateStatus) => {
      focusManager.setFocused(status === "active");
    },
  );

  return () => {
    appFocusSubscribed = false;
    subscription.remove();
  };
};
