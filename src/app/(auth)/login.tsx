import { useState } from "react";
import {
  Linking,
  Platform,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import {
  GoogleSignin,
  isErrorWithCode,
  statusCodes,
} from "@react-native-google-signin/google-signin";
import { ButtonLoader } from "@/components/BloodLoader";
import { loginWithGoogle } from "@/api/auth";
import { API_URL } from "@/api/config";
import { useAuth } from "@/context/AuthContext";
import { saveAuthTokens } from "@/lib/token-storage";

const GOOGLE_WEB_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() ?? "";

const openLegalPage = (path: "/terms" | "/privacy") => {
  Linking.openURL(`${API_URL}${path}`).catch((err) =>
    console.warn("Could not open legal page:", err),
  );
};

export default function LoginScreen() {
  const router = useRouter();
  const { login } = useAuth();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleGooglePress = async () => {
    setError("");

    if (Platform.OS === "web") {
      setError("Google Sign-In is supported on Android/iOS mobile builds.");
      return;
    }

    if (!GOOGLE_WEB_CLIENT_ID) {
      setError("Google Sign-In is not configured.");
      return;
    }

    try {
      setLoading(true);

      await GoogleSignin.hasPlayServices({
        showPlayServicesUpdateDialog: true,
      });

      const response = await GoogleSignin.signIn();

      if (response.type === "cancelled") {
        return;
      }

      let idToken = response.data.idToken;
      if (!idToken) {
        const tokens = await GoogleSignin.getTokens();
        idToken = tokens.idToken;
      }

      if (!idToken) {
        setError("Unable to obtain Google ID token. Please try again.");
        return;
      }

      const result = await loginWithGoogle({ idToken });
      const accessToken = result.accessToken || result.token || "";
      await saveAuthTokens(accessToken, result.refreshToken);
      await login(result.needsOnboarding);

      router.replace(
        result.needsOnboarding ? "/(auth)/complete-profile" : "/home",
      );
    } catch (err: any) {
      if (isErrorWithCode(err)) {
        if (err.code === statusCodes.SIGN_IN_CANCELLED) {
          return;
        }
        if (err.code === statusCodes.IN_PROGRESS) {
          setError("Google sign-in is already in progress.");
          return;
        }
        if (err.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
          setError("Google Play Services is unavailable on this device.");
          return;
        }
      }

      setError(
        err?.response?.data?.message ||
          err?.message ||
          "Google sign-in failed. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <View className="flex-1 justify-center bg-[#FAF8F5] px-6">
      {/* Branding */}
      <Text className="text-4xl font-bold text-[#B42335]">DUA</Text>
      <Text className="mt-2 text-sm text-gray-500">Digital Unity for All</Text>

      {/* Heading */}
      <Text className="mt-12 text-3xl font-bold text-gray-900">
        Every drop brings us closer.
      </Text>
      <Text className="mt-3 text-base leading-6 text-gray-500">
        Sign in with your Google account to connect with donors and patients
        nearby.
      </Text>

      {/* Continue with Google */}
      <TouchableOpacity
        onPress={handleGooglePress}
        disabled={loading}
        className={`mt-10 items-center rounded-xl bg-[#B42335] py-4 ${
          loading ? "opacity-70" : ""
        }`}
      >
        {loading ? (
          <ButtonLoader />
        ) : (
          <Text className="text-base font-bold text-white">
            Continue with Google
          </Text>
        )}
      </TouchableOpacity>

      {/* Inline error message */}
      {error ? (
        <Text className="mt-4 text-center text-sm text-red-600">{error}</Text>
      ) : null}

      {/* Footer */}
      <Text className="mt-8 text-center text-xs leading-5 text-gray-500">
        Your contact details are only shared with a requester or donor when a
        donation request is accepted.
      </Text>
      <Text className="mt-4 text-center text-xs leading-5 text-gray-500">
        By continuing, you agree to our{" "}
        <Text
          accessibilityRole="link"
          className="font-semibold text-[#B42335] underline"
          onPress={() => openLegalPage("/terms")}
        >
          Terms of Service
        </Text>{" "}
        and{" "}
        <Text
          accessibilityRole="link"
          className="font-semibold text-[#B42335] underline"
          onPress={() => openLegalPage("/privacy")}
        >
          Privacy Policy
        </Text>
        .
      </Text>
    </View>
  );
}
