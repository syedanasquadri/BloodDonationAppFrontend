import "../global.css";
import { useEffect } from "react";
import { Platform, View } from "react-native";
import {
  Stack,
  useNavigationContainerRef,
  useRouter,
  useSegments,
} from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GoogleSignin } from "@react-native-google-signin/google-signin";
import { QueryClientProvider } from "@tanstack/react-query";
import BloodLoader from "@/components/BloodLoader";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { NotificationProvider } from "@/context/NotificationContext";
import { useUpdatePrompt } from "@/hooks/use-update-prompt";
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
  const { isAuthenticated, isLoading, needsOnboarding, profileWaitOver } =
    useAuth();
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

    const atStartScreen = (segments as readonly string[]).length === 0;
    // On a slow or failed connection, don't keep a signed-in user waiting.
    const canOpenHome =
      needsOnboarding === false || (needsOnboarding === null && profileWaitOver);

    if (isAuthenticated && canOpenHome && (inAuthGroup || atStartScreen)) {
      router.replace("/home");
    }
  }, [
    isAuthenticated,
    isLoading,
    needsOnboarding,
    profileWaitOver,
    segments,
    router,
  ]);

  if (isLoading) {
    return (
      <View className="flex-1 bg-[#FAF8F5]">
        <BloodLoader fill size={72} />
      </View>
    );
  }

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
  useUpdatePrompt();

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
          {/* Every screen has a light background. */}
          <StatusBar style="dark" />
          <RootNavigator />
        </NotificationProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default isSentryEnabled ? Sentry.wrap(Layout) : Layout;
