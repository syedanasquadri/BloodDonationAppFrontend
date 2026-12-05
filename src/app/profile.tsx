import { isAxiosError } from "axios";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  BackHandler,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  deleteMyAccount,
  getCurrentUserProfile,
  updateUserProfile,
} from "@/api/users";
import type {
  UpdateUserProfileInput,
} from "@/api/users";
import BloodLoader from "@/components/BloodLoader";
import LastDonationSheet from "@/components/LastDonationSheet";
import { BLOOD_GROUPS, getBloodGroupLabel } from "@/constants/bloodGroups";
import type { BloodGroup } from "@/constants/bloodGroups";
import { useAuth } from "@/context/AuthContext";
import { getCurrentLocationWithAddress } from "@/lib/location";
import { queryKeys } from "@/lib/query-keys";

const getErrorMessage = (error: unknown): string => {
  if (isAxiosError(error)) {
    const responseMessage = error.response?.data?.message;
    if (typeof responseMessage === "string") return responseMessage;
    if (!error.response) return "Check your connection and try again.";
  }

  return "Unable to load your profile. Please try again.";
};

const getSaveErrorMessage = (error: unknown): string => {
  if (isAxiosError(error)) {
    const responseMessage = error.response?.data?.message;
    if (typeof responseMessage === "string") return responseMessage;
    if (!error.response) return "Check your connection and try again.";
  }

  return "Unable to save your profile. Please try again.";
};

const getInitials = (name?: string | null) =>
  name
    ?.trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "DU";

const formatPhone = (phone?: string | null): string | null => {
  if (!phone) return null;
  const digits = phone.replace(/^\+91/, "");
  return /^\d{10}$/.test(digits)
    ? `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`
    : phone;
};

const DONATION_REST_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

const formatDay = (date: Date) =>
  date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

type MenuRowProps = {
  icon: string;
  title: string;
  subtitle?: string;
  onPress: () => void;
  isLast?: boolean;
};

function MenuRow({ icon, title, subtitle, onPress, isLast = false }: MenuRowProps) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className={`flex-row items-center px-4 py-3.5 active:bg-red-50 ${
        isLast ? "" : "border-b border-border"
      }`}
    >
      <View className="mr-3 h-10 w-10 items-center justify-center rounded-full bg-red-50">
        <Text className="text-lg">{icon}</Text>
      </View>
      <View className="flex-1">
        <Text className="text-base font-semibold text-text">{title}</Text>
        {subtitle ? (
          <Text className="mt-0.5 text-sm leading-5 text-muted" numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Text className="ml-2 text-2xl text-muted">›</Text>
    </Pressable>
  );
}

type EditFieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  editable?: boolean;
};

function EditField({ label, value, onChangeText, editable = true }: EditFieldProps) {
  return (
    <View className="mb-4">
      <Text className="mb-2 text-sm font-semibold text-text">{label}</Text>
      <TextInput
        className="rounded-xl border border-border bg-white px-4 py-3 text-base text-text"
        value={value}
        onChangeText={onChangeText}
        editable={editable}
      />
    </View>
  );
}

export default function ProfileScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { logout, setAuthUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [draft, setDraft] = useState<UpdateUserProfileInput>({});
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationStatus, setLocationStatus] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const profileQuery = useQuery({
    queryKey: queryKeys.profile,
    queryFn: ({ signal }) => getCurrentUserProfile(signal),
  });

  const updateProfileMutation = useMutation({
    mutationFn: ({
      userId,
      input,
    }: {
      userId: number;
      input: UpdateUserProfileInput;
    }) => updateUserProfile(userId, input),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.profile, updated);
      setAuthUser(updated);
      setEditing(false);
      setSaveError(null);
    },
    onError: (error) => {
      setSaveError(getSaveErrorMessage(error));
    },
  });

  const availabilityMutation = useMutation({
    mutationFn: ({ userId, isAvailable }: { userId: number; isAvailable: boolean }) =>
      updateUserProfile(userId, { isAvailable }),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.profile, updated);
      setAuthUser(updated);
    },
    onError: (error) => {
      Alert.alert("Couldn't update", getSaveErrorMessage(error));
    },
  });

  const [donationSheetOpen, setDonationSheetOpen] = useState(false);
  // When the screen opened; enough precision to tell whether a donor is resting.
  const [openedAt] = useState(() => Date.now());
  const [deleting, setDeleting] = useState(false);

  const lastDonationMutation = useMutation({
    mutationFn: ({ userId, lastDonatedAt }: { userId: number; lastDonatedAt: string | null }) =>
      updateUserProfile(userId, { lastDonatedAt }),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.profile, updated);
      setAuthUser(updated);
      setDonationSheetOpen(false);
    },
    onError: (error) => {
      Alert.alert("Couldn't save", getSaveErrorMessage(error));
    },
  });

  const profile = profileQuery.data ?? null;
  const lastDonated = profile?.lastDonatedAt ? new Date(profile.lastDonatedAt) : null;
  const restUntil = lastDonated
    ? new Date(lastDonated.getTime() + DONATION_REST_DAYS * DAY_MS)
    : null;
  const isResting = restUntil !== null && restUntil.getTime() > openedAt;
  // Show the new position straight away while it is being saved.
  const isAvailable = availabilityMutation.isPending
    ? availabilityMutation.variables.isAvailable
    : (profile?.isAvailable ?? true);
  const place = [profile?.city, profile?.state]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(", ");
  const loading = profileQuery.isPending;
  const loadError = profileQuery.error ? getErrorMessage(profileQuery.error) : null;
  const saving = updateProfileMutation.isPending;

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) {
        clearTimeout(statusTimerRef.current);
      }
    };
  }, []);

  const setTimedLocationStatus = (message: string, durationMs = 3500) => {
    if (statusTimerRef.current) {
      clearTimeout(statusTimerRef.current);
    }
    setLocationStatus(message);
    statusTimerRef.current = setTimeout(() => {
      setLocationStatus(null);
    }, durationMs);
  };

  const beginEditing = () => {
    if (!profile) return;
    if (statusTimerRef.current) {
      clearTimeout(statusTimerRef.current);
    }
    setDraft({
      name: profile.name ?? "",
      phone: profile.phone?.replace(/^\+91/, "") ?? "",
      bloodGroup: profile.bloodGroup ?? undefined,
      address: profile.address,
      city: profile.city,
      state: profile.state,
      latitude: profile.latitude,
      longitude: profile.longitude,
    });
    setSaveError(null);
    setLocationStatus(null);
    setEditing(true);
  };

  const cancelEditing = () => {
    if (statusTimerRef.current) {
      clearTimeout(statusTimerRef.current);
    }
    setEditing(false);
    setSaveError(null);
    setLocationStatus(null);
  };

  // The phone's Back button closes the edit form instead of leaving the screen.
  useEffect(() => {
    if (!editing) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!saving) cancelEditing();
      return true;
    });
    return () => subscription.remove();
  });

  const handleUseCurrentLocation = async () => {
    try {
      setLocationLoading(true);
      setLocationStatus(null);
      if (statusTimerRef.current) {
        clearTimeout(statusTimerRef.current);
      }
      const loc = await getCurrentLocationWithAddress();
      if (!loc) {
        setTimedLocationStatus("Location permission denied or unavailable.", 4000);
        return;
      }
      setDraft((current) => ({
        ...current,
        latitude: loc.latitude,
        longitude: loc.longitude,
        address: loc.address ? loc.address : current.address,
        city: loc.city ? loc.city : current.city,
        state: loc.state ? loc.state : current.state,
      }));
      setTimedLocationStatus("Location captured successfully.");
    } catch {
      setTimedLocationStatus("Unable to determine location.", 4000);
    } finally {
      setLocationLoading(false);
    }
  };

  const saveProfile = async () => {
    if (!profile) return;
    if (!draft.name?.trim()) {
      setSaveError("Name is required.");
      return;
    }
    const cleanedPhone = draft.phone?.trim() ?? "";
    if (!/^[6-9]\d{9}$/.test(cleanedPhone)) {
      setSaveError("Enter a valid 10-digit Indian mobile number.");
      return;
    }
    if (!draft.bloodGroup) {
      setSaveError("Select your blood group.");
      return;
    }

    setSaveError(null);
    await updateProfileMutation
      .mutateAsync({
        userId: profile.id,
        input: {
          name: draft.name.trim(),
          phone: cleanedPhone,
          bloodGroup: draft.bloodGroup,
          address: draft.address?.trim() || null,
          city: draft.city?.trim() || null,
          state: draft.state?.trim() || null,
          latitude:
            draft.latitude !== undefined ? draft.latitude : profile.latitude,
          longitude:
            draft.longitude !== undefined
              ? draft.longitude
              : profile.longitude,
        },
      })
      .catch(() => {});
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      router.replace("/(auth)/login");
    } finally {
      setLoggingOut(false);
    }
  };

  const confirmLogout = () => {
    Alert.alert(
      "Log out?",
      "You will need to sign in again to use DUA.",
      [
        { text: "Stay signed in", style: "cancel" },
        { text: "Log out", style: "destructive", onPress: () => void handleLogout() },
      ],
    );
  };

  const confirmDeleteAccount = () => {
    if (!profile) return;
    Alert.alert(
      "Delete your account?",
      "Your profile and all your requests will be deleted for ever. This cannot be undone.",
      [
        { text: "Keep my account", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            try {
              await deleteMyAccount(profile.id);
              await logout();
              router.replace("/(auth)/login");
            } catch (error) {
              Alert.alert(
                "Couldn't delete your account",
                isAxiosError(error) && typeof error.response?.data?.message === "string"
                  ? error.response.data.message
                  : "Check your connection and try again.",
              );
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    );
  };

  const setDraftText = (field: "name" | "address" | "city" | "state", value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
  };

  return (
    <SafeAreaView className="flex-1 bg-[#FAF8F5]" edges={["top", "bottom"]}>
      <ScrollView
        className="flex-1"
        contentContainerClassName="px-5 pb-10 pt-3"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View className="mb-6 flex-row items-center justify-between">
          <Pressable
            accessibilityRole="button"
            onPress={() => (editing ? cancelEditing() : router.back())}
            disabled={saving}
            className="rounded-xl border border-border bg-white px-4 py-2.5"
          >
            <Text className="font-semibold text-primary">Back</Text>
          </Pressable>
          <Text className="text-lg font-bold text-text">
            {editing ? "Edit profile" : "My Profile"}
          </Text>
          <View className="w-[58px]" />
        </View>

        {loading ? (
          <View className="items-center py-16">
            <BloodLoader message="Loading your profile..." />
          </View>
        ) : loadError ? (
          <View className="items-center rounded-2xl border border-border bg-white p-6">
            <Text className="mb-4 text-center text-error">{loadError}</Text>
            <Pressable
              className="rounded-xl bg-primary px-6 py-3"
              onPress={() => void profileQuery.refetch()}
            >
              <Text className="font-bold text-white">Retry</Text>
            </Pressable>
          </View>
        ) : profile ? (
          <>
            {editing ? (
              <View className="mb-5 rounded-2xl border border-border bg-white p-5">
                <EditField
                  label="Name"
                  value={draft.name ?? ""}
                  onChangeText={(value) => setDraftText("name", value)}
                />
                <View className="mb-4">
                  <Text className="mb-2 text-sm font-semibold text-text">
                    Mobile Number
                  </Text>
                  <View className="flex-row items-center rounded-xl border border-border bg-white px-4">
                    <Text className="mr-2 font-semibold text-text">+91</Text>
                    <TextInput
                      className="flex-1 py-3 text-base text-text"
                      value={draft.phone ?? ""}
                      keyboardType="phone-pad"
                      maxLength={10}
                      onChangeText={(value) =>
                        setDraft((current) => ({
                          ...current,
                          phone: value.replace(/\D/g, ""),
                        }))
                      }
                      editable={!saving}
                    />
                  </View>
                </View>
                <Text className="mb-2 text-sm font-semibold text-text">
                  Blood group
                </Text>
                <View className="mb-4 flex-row flex-wrap gap-2">
                  {BLOOD_GROUPS.map((group) => (
                    <Pressable
                      key={group.value}
                      disabled={saving}
                      onPress={() =>
                        setDraft((current) => ({
                          ...current,
                          bloodGroup: group.value as BloodGroup,
                        }))
                      }
                      className={`rounded-full border px-3 py-2 ${draft.bloodGroup === group.value ? "border-primary bg-primary" : "border-border bg-white"}`}
                    >
                      <Text
                        className={`font-semibold ${draft.bloodGroup === group.value ? "text-white" : "text-text"}`}
                      >
                        {group.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <View className="mb-3 flex-row items-center justify-between">
                  <Text className="text-sm font-semibold text-text">
                    Location
                  </Text>
                  <Pressable
                    onPress={handleUseCurrentLocation}
                    disabled={locationLoading || saving}
                    className="flex-row items-center rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 active:opacity-70"
                  >
                    {locationLoading ? (
                      <BloodLoader size={20} />
                    ) : (
                      <Text className="text-xs font-bold text-primary">
                        📍 Use my current location
                      </Text>
                    )}
                  </Pressable>
                </View>
                {locationStatus ? (
                  <Text
                    className={`mb-3 text-xs ${
                      draft.latitude !== undefined && draft.latitude !== null
                        ? "text-green-700"
                        : "text-muted"
                    }`}
                  >
                    {locationStatus}
                  </Text>
                ) : null}
                <EditField
                  label="Address"
                  value={draft.address ?? ""}
                  onChangeText={(value) => setDraftText("address", value)}
                />
                <EditField
                  label="City"
                  value={draft.city ?? ""}
                  onChangeText={(value) => setDraftText("city", value)}
                />
                <EditField
                  label="State"
                  value={draft.state ?? ""}
                  onChangeText={(value) => setDraftText("state", value)}
                />
                {saveError ? (
                  <Text className="mb-4 text-sm text-error">{saveError}</Text>
                ) : null}
                <View className="flex-row gap-3">
                  <Pressable
                    className="flex-1 items-center rounded-xl border border-border bg-white py-3"
                    onPress={cancelEditing}
                    disabled={saving}
                  >
                    <Text className="font-bold text-text">Cancel</Text>
                  </Pressable>
                  <Pressable
                    className="flex-1 items-center rounded-xl bg-primary py-3"
                    onPress={() => void saveProfile()}
                    disabled={saving}
                  >
                    <Text className="font-bold text-white">
                      {saving ? "Saving..." : "Save Changes"}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <>
                <View className="mb-4 rounded-3xl bg-[#B42335] p-5">
                  <View className="flex-row items-center">
                    <View className="h-16 w-16 items-center justify-center rounded-full bg-white">
                      <Text className="text-xl font-bold text-[#B42335]">
                        {getInitials(profile.name)}
                      </Text>
                    </View>
                    <View className="ml-4 flex-1">
                      <Text className="text-xl font-bold text-white" numberOfLines={2}>
                        {profile.name?.trim() || "Add your name"}
                      </Text>
                      <Text className="mt-1 text-base text-red-100">
                        {formatPhone(profile.phone) ?? "No mobile number"}
                      </Text>
                    </View>
                  </View>
                  <View className="mt-5 flex-row items-center justify-between rounded-2xl bg-white/15 px-4 py-3">
                    <Text className="text-base text-white">My blood group</Text>
                    <Text className="text-2xl font-extrabold text-white">
                      {profile.bloodGroup
                        ? getBloodGroupLabel(profile.bloodGroup)
                        : "Not set"}
                    </Text>
                  </View>
                </View>

                {profile.isSuspended ? (
                  <View className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4">
                    <Text className="text-base font-bold text-red-800">Your account is paused</Text>
                    <Text className="mt-1 text-sm leading-5 text-red-800">
                      Other users reported problems, so you can&apos;t send requests for now.
                      If you think this is a mistake, please contact ILM Foundation.
                    </Text>
                  </View>
                ) : null}

                {isResting && restUntil ? (
                  <View className="mb-4 rounded-2xl border border-blue-200 bg-blue-50 p-4">
                    <Text className="text-base font-bold text-text">
                      Thank you for giving blood 🙏
                    </Text>
                    <Text className="mt-1 text-sm leading-5 text-text">
                      You are resting until {formatDay(restUntil)}. We won&apos;t send you
                      requests until then.
                    </Text>
                  </View>
                ) : null}

                <View
                  className={`mb-4 flex-row items-center rounded-2xl border p-4 ${
                    isAvailable
                      ? "border-green-200 bg-green-50"
                      : "border-border bg-white"
                  }`}
                >
                  <View className="mr-3 flex-1">
                    <Text
                      className={`text-base font-bold ${isAvailable ? "text-success" : "text-text"}`}
                    >
                      {isAvailable ? "I can donate blood" : "I can't donate right now"}
                    </Text>
                    <Text className="mt-1 text-sm leading-5 text-muted">
                      {isAvailable
                        ? "People who need your blood group can send you requests."
                        : "You won't be shown to people looking for blood. Turn this on when you are ready."}
                    </Text>
                  </View>
                  <Switch
                    accessibilityLabel="I can donate blood"
                    value={isAvailable}
                    onValueChange={(value) =>
                      availabilityMutation.mutate({
                        userId: profile.id,
                        isAvailable: value,
                      })
                    }
                    disabled={availabilityMutation.isPending}
                    trackColor={{ false: "#D1D5DB", true: "#15803D" }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                <View className="mb-4 overflow-hidden rounded-2xl border border-border bg-white">
                  <MenuRow
                    icon="✏️"
                    title="Edit my details"
                    subtitle="Name, mobile, blood group"
                    onPress={beginEditing}
                  />
                  <MenuRow
                    icon="🩸"
                    title="Last time I gave blood"
                    subtitle={lastDonated ? formatDay(lastDonated) : "Not added"}
                    onPress={() => setDonationSheetOpen(true)}
                  />
                  <MenuRow
                    icon="📍"
                    title="My location"
                    subtitle={
                      profile.latitude == null || profile.longitude == null
                        ? "Not saved. Tap to add, so people nearby can find you"
                        : place || profile.address?.trim() || "Saved"
                    }
                    onPress={beginEditing}
                    isLast
                  />
                </View>

                <View className="mb-4 overflow-hidden rounded-2xl border border-border bg-white">
                  <MenuRow
                    icon="📋"
                    title="My requests"
                    subtitle="Requests you sent to donors"
                    onPress={() => router.push("/my-requests")}
                  />
                  <MenuRow
                    icon="🔔"
                    title="Notification settings"
                    subtitle="Choose which alerts you get"
                    onPress={() => router.push("/notification-preferences")}
                    isLast
                  />
                </View>

                <Pressable
                  accessibilityRole="button"
                  className="mt-1 h-12 items-center justify-center rounded-xl active:opacity-70"
                  onPress={confirmLogout}
                  disabled={loggingOut}
                >
                  <Text className="font-bold text-error">
                    {loggingOut ? "Logging out..." : "Log out"}
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  className="h-10 items-center justify-center active:opacity-70"
                  onPress={confirmDeleteAccount}
                  disabled={deleting || loggingOut}
                >
                  <Text className="text-sm text-muted underline">
                    {deleting ? "Deleting account..." : "Delete my account"}
                  </Text>
                </Pressable>

                <LastDonationSheet
                  visible={donationSheetOpen}
                  saving={lastDonationMutation.isPending}
                  onClose={() => setDonationSheetOpen(false)}
                  onChoose={(lastDonatedAt) =>
                    lastDonationMutation.mutate({ userId: profile.id, lastDonatedAt })
                  }
                />
              </>
            )}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
