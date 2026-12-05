import { useEffect } from "react";
import { Alert, AppState, Linking, Platform } from "react-native";
import Constants from "expo-constants";
import { API_URL } from "@/api/config";

const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;

type AppVersionResponse = {
  android?: { latestVersionCode?: number | null; downloadUrl?: string };
};

let lastCheckedAt = 0;

const checkForUpdate = async () => {
  const installed = Constants.expoConfig?.android?.versionCode;
  if (!installed || Date.now() - lastCheckedAt < CHECK_INTERVAL_MS) return;
  lastCheckedAt = Date.now();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${API_URL}/api/app-version`, {
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Status ${response.status}`);

    const { android } = (await response.json()) as AppVersionResponse;
    const latest = android?.latestVersionCode;
    const downloadUrl = android?.downloadUrl;
    if (!latest || latest <= installed || !downloadUrl?.startsWith("https://")) {
      return;
    }

    Alert.alert(
      "Update available",
      "A new version of DUA is ready. Download it, then open the file and tap Update.",
      [
        { text: "Later", style: "cancel" },
        {
          text: "Download",
          onPress: () => {
            Linking.openURL(downloadUrl).catch((err) =>
              console.warn("Could not open the update link:", err),
            );
          },
        },
      ],
    );
  } catch (err) {
    // Never block the app on this; try again next time it is opened.
    lastCheckedAt = 0;
    console.warn("Update check failed:", err);
  } finally {
    clearTimeout(timeout);
  }
};

/** Offers the latest APK when the app is opened, at most once every few hours. */
export function useUpdatePrompt() {
  useEffect(() => {
    if (Platform.OS !== "android") return;

    void checkForUpdate();
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") void checkForUpdate();
    });

    return () => subscription.remove();
  }, []);
}
