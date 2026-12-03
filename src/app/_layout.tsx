import "../global.css";
import { useEffect } from "react";
import { Platform } from "react-native";
import {
  Stack,
  useNavigationContainerRef,
  useRouter,
  useSegments,
} from "expo-router";
import { GoogleSignin } from "@react-native-google-signin/google-signin";
import { QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { NotificationProvider } from "@/context/NotificationContext";
import { queryClient, subscribeAppFocusManager } from "@/lib/query-client";
import {
  Sentry,
  isSentryEnabled,
  navigationIntegration,
} from "@/lib/sentry";

const GOOGLE_WEB_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() ?? "";

if (Platform.OS !== "web" && GOOGLE_WEB_CLIENT_ID) {
  GoogleSignin.configure({
    webClientId: GOOGLE_WEB_CLIENT_ID,
  });
}

function RootNavigator() {
  const { isAuthenticated, isLoading, needsOnboarding } = useAuth();
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === "(auth)";
    const currentScreen = (segments as readonly string[])[1];

    if (!isAuthenticated && !inAuthGroup) {
      router.replace("/(auth)/login");
      return;
    }

    if (
      isAuthenticated &&
      needsOnboarding === true &&
      currentScreen !== "complete-profile"
    ) {
      router.replace("/(auth)/complete-profile");
      return;
    }

    if (
      isAuthenticated &&
      needsOnboarding === false &&
      inAuthGroup
    ) {
      router.replace("/home");
    }
  }, [isAuthenticated, isLoading, needsOnboarding, segments, router]);

  if (isLoading) return null;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
      }}
    />
  );
}

function Layout() {
  const navigationRef = useNavigationContainerRef();

  useEffect(() => {
    if (isSentryEnabled && navigationRef) {
      navigationIntegration.registerNavigationContainer(navigationRef);
    }
  }, [navigationRef]);

  useEffect(() => {
    return subscribeAppFocusManager();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <NotificationProvider>
          <RootNavigator />
        </NotificationProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default isSentryEnabled ? Sentry.wrap(Layout) : Layout;
