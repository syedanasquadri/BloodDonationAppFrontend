import axios from "axios";
import { useEffect, useRef, useState } from "react";
import { View, Text, Pressable, ScrollView } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { getDonors } from "@/api/donors";
import DonorCard from "@/components/DonorCard";
import DonationRequestSheet from "@/components/DonationRequestSheet";
import Toast from "@/components/Toast";
import type { DonorSearchResult } from "@/types/donorTypes";
import {
  createDonationRequest,
  triggerEmergencyBroadcast,
  type EmergencyBroadcastRecord,
  type UrgencyLevel,
} from "@/api/donationRequests";
import {
  BLOOD_GROUPS,
  getBloodGroupLabel,
  getCompatibleBloodGroupLabels,
} from "@/constants/bloodGroups";
import type { BloodGroup } from "@/constants/bloodGroups";
import { useAuth } from "@/context/AuthContext";
import { getCurrentLocationWithAddress } from "@/lib/location";

const isBloodGroup = (value: string | undefined): value is BloodGroup =>
  BLOOD_GROUPS.some((group) => group.value === value);

const getErrorMessage = (error: unknown): string => {
  if (axios.isAxiosError(error)) {
    const responseMessage = error.response?.data?.message;
    if (typeof responseMessage === "string") return responseMessage;
    if (!error.response) return "Check your connection and try again.";
  }

  return "Unable to load donors. Please try again.";
};

const getRequestErrorMessage = (error: unknown): string => {
  if (axios.isAxiosError(error)) {
    const responseMessage = error.response?.data?.message;
    if (typeof responseMessage === "string") return responseMessage;
    if (!error.response) return "Check your connection and try again.";
  }

  return "We couldn't send the request. Please try again.";
};

export default function Donors() {
  const router = useRouter();
  const { bloodGroup: bloodGroupParam } = useLocalSearchParams<{
    bloodGroup?: string | string[];
  }>();
  const bloodGroup = Array.isArray(bloodGroupParam)
    ? bloodGroupParam[0]
    : bloodGroupParam;
  const validBloodGroup = isBloodGroup(bloodGroup) ? bloodGroup : undefined;

  const { user } = useAuth();
  const [userCoords, setUserCoords] = useState<{
    lat?: number;
    lng?: number;
  } | null>(null);

  const [donors, setDonors] = useState<DonorSearchResult[]>([]);
  const [resultsBloodGroup, setResultsBloodGroup] = useState<BloodGroup>();
  const [selectedDonor, setSelectedDonor] = useState<DonorSearchResult | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{
    bloodGroup: BloodGroup | undefined;
    message: string;
  } | null>(null);
  const [retry, setRetry] = useState(0);
  const [requestStatus, setRequestStatus] = useState<
    "idle" | "sending" | "error"
  >("idle");
  const [requestError, setRequestError] = useState<string | null>(null);
  const [requestedDonorIds, setRequestedDonorIds] = useState<Set<number>>(
    () => new Set(),
  );
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [broadcastSheetOpen, setBroadcastSheetOpen] = useState(false);
  const [activeBroadcast, setActiveBroadcast] =
    useState<EmergencyBroadcastRecord | null>(null);
  const requestInFlight = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Silently resolve user GPS coordinates on mount (falling back to AuthContext saved coordinates)
  useEffect(() => {
    let active = true;

    const resolveCoordinates = async () => {
      try {
        const loc = await getCurrentLocationWithAddress();
        if (!active) return;
        if (loc) {
          setUserCoords({ lat: loc.latitude, lng: loc.longitude });
          return;
        }
      } catch {
        // Fall back gracefully
      }

      if (!active) return;
      if (user?.latitude != null && user?.longitude != null) {
        setUserCoords({ lat: user.latitude, lng: user.longitude });
      } else {
        setUserCoords({});
      }
    };

    void resolveCoordinates();

    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (userCoords === null) return;

    const controller = new AbortController();
    let active = true;

    const fetchDonors = async () => {
      setDonors([]);
      setResultsBloodGroup(undefined);
      setSelectedDonor(null);
      setError(null);
      setRequestStatus("idle");
      setRequestError(null);

      if (!validBloodGroup) {
        setLoading(false);
        setError({
          bloodGroup: undefined,
          message: "Choose a valid blood group to search for donors.",
        });
        return;
      }

      setLoading(true);
      try {
        const data = await getDonors(
          {
            bloodGroup: validBloodGroup,
            lat: userCoords.lat,
            lng: userCoords.lng,
          },
          controller.signal,
        );

        if (!active) return;
        setDonors(data);
        setResultsBloodGroup(validBloodGroup);
      } catch (err) {
        if (active && !controller.signal.aborted) {
          setError({
            bloodGroup: validBloodGroup,
            message: getErrorMessage(err),
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void fetchDonors();
    return () => {
      active = false;
      controller.abort();
    };
  }, [validBloodGroup, retry, userCoords]);

  const visibleDonors =
    validBloodGroup && resultsBloodGroup === validBloodGroup ? donors : [];
  const visibleError =
    error && error.bloodGroup === validBloodGroup ? error.message : null;
  const isLoading =
    loading ||
    (validBloodGroup !== undefined &&
      resultsBloodGroup !== validBloodGroup &&
      visibleError === null);
  const visibleSelectedDonor =
    validBloodGroup && resultsBloodGroup === validBloodGroup
      ? selectedDonor
      : null;

  const handleSendRequest = async (details?: {
    bloodGroup?: BloodGroup;
    hospitalName?: string;
    hospitalCity?: string;
    urgency?: UrgencyLevel;
  }) => {
    if (!validBloodGroup || requestInFlight.current) return;

    if (broadcastSheetOpen) {
      requestInFlight.current = true;
      setRequestStatus("sending");
      setRequestError(null);
      try {
        const created = await triggerEmergencyBroadcast({
          bloodGroup: details?.bloodGroup ?? validBloodGroup,
          lat: userCoords?.lat,
          lng: userCoords?.lng,
          hospitalName: details?.hospitalName,
          hospitalCity: details?.hospitalCity,
          urgency: details?.urgency ?? "CRITICAL",
        });

        if (!mounted.current) return;
        setActiveBroadcast(created);
        setBroadcastSheetOpen(false);
        setRequestStatus("idle");
        setSuccessMessage(
          `Wave ${created.currentWave}: Notified ${created.notifiedCount} nearest donors.`,
        );
      } catch (requestFailure) {
        if (mounted.current) {
          setRequestError(getRequestErrorMessage(requestFailure));
          setRequestStatus("error");
        }
      } finally {
        requestInFlight.current = false;
      }
      return;
    }

    if (!visibleSelectedDonor) return;
    if (requestedDonorIds.has(visibleSelectedDonor.id)) return;

    requestInFlight.current = true;
    setRequestStatus("sending");
    setRequestError(null);
    try {
      await createDonationRequest({
        donorId: visibleSelectedDonor.id,
        bloodGroup: validBloodGroup,
        hospitalName: details?.hospitalName,
        hospitalCity: details?.hospitalCity,
        urgency: details?.urgency,
      });

      if (!mounted.current) return;
      const donorId = visibleSelectedDonor.id;
      const donorName = visibleSelectedDonor.name;
      setRequestedDonorIds((previous) => new Set(previous).add(donorId));
      setSelectedDonor(null);
      setRequestStatus("idle");
      setSuccessMessage(`Request sent successfully to ${donorName}.`);
    } catch (requestFailure) {
      if (mounted.current) {
        setRequestError(getRequestErrorMessage(requestFailure));
        setRequestStatus("error");
      }
    } finally {
      requestInFlight.current = false;
    }
  };

  const bloodGroupLabel = validBloodGroup
    ? getBloodGroupLabel(validBloodGroup)
    : "";
  const compatibleGroupLabels = validBloodGroup
    ? getCompatibleBloodGroupLabels(validBloodGroup)
    : [];

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        className="flex-1"
        contentContainerClassName="px-5 pt-16 pb-10"
        keyboardShouldPersistTaps="handled"
      >
        <Text className="text-3xl font-bold text-text">Available Donors</Text>
        <Text className="mb-4 mt-2 text-base text-muted">
          Compatible donors for {bloodGroupLabel}
        </Text>
        {validBloodGroup && (
          <View className="mb-6 rounded-2xl border border-red-200 bg-red-50/70 p-4">
            <Text className="text-xs font-bold uppercase tracking-wider text-red-700">
              Urgent Need?
            </Text>
            <Text className="mt-1 text-sm leading-5 text-text">
              Alert the 10 nearest compatible donors at once and automatically expand every 5 minutes until accepted.
            </Text>
            <Pressable
              accessibilityRole="button"
              className="mt-3 h-12 items-center justify-center rounded-xl bg-primary px-4 active:opacity-85"
              onPress={() => {
                if (requestInFlight.current) return;
                setSelectedDonor(null);
                setBroadcastSheetOpen(true);
                setRequestStatus("idle");
                setRequestError(null);
              }}
            >
              <Text className="font-bold text-white">
                Emergency Broadcast (10 Nearest Donors)
              </Text>
            </Pressable>
            {activeBroadcast && (
              <Pressable
                accessibilityRole="button"
                className="mt-2.5 items-center py-1"
                onPress={() => router.push("/my-requests")}
              >
                <Text className="text-xs font-semibold text-primary">
                  Wave {activeBroadcast.currentWave} active · Track live status in My Requests →
                </Text>
              </Pressable>
            )}
          </View>
        )}
        {isLoading && (
          <Text className="text-muted">Searching for donors...</Text>
        )}

        {!isLoading && visibleError && (
          <View className="items-center">
            <Text className="mb-3 text-error">{visibleError}</Text>
            <Pressable
              className="rounded-xl bg-primary px-6 py-3"
              onPress={() => setRetry((prev) => prev + 1)}
            >
              <Text className="font-bold text-white">Retry</Text>
            </Pressable>
          </View>
        )}

        {!isLoading && !visibleError && visibleDonors.length === 0 && (
          <Text className="text-muted">
            {compatibleGroupLabels.length > 0
              ? `No compatible donors (${compatibleGroupLabels.join(", ")}) are currently available.`
              : "No compatible donors are currently available."}
          </Text>
        )}
        {visibleDonors.map((donor) => (
          <DonorCard
            key={donor.id}
            name={donor.name}
            bloodGroup={donor.bloodGroup}
            city={donor.city}
            state={donor.state}
            distanceKm={donor.distanceKm}
            matchType={donor.matchType}
            requested={requestedDonorIds.has(donor.id)}
            disabled={requestStatus === "sending"}
            onRequest={() => {
              if (requestedDonorIds.has(donor.id) || requestInFlight.current)
                return;
              setSelectedDonor(donor);
              setRequestStatus("idle");
              setRequestError(null);
            }}
          />
        ))}
      </ScrollView>

      <DonationRequestSheet
        donor={visibleSelectedDonor}
        broadcastBloodGroup={broadcastSheetOpen ? (validBloodGroup ?? null) : null}
        visible={visibleSelectedDonor !== null || broadcastSheetOpen}
        sending={requestStatus === "sending"}
        error={requestError}
        onClose={() => {
          if (requestInFlight.current) return;
          setSelectedDonor(null);
          setBroadcastSheetOpen(false);
          setRequestStatus("idle");
          setRequestError(null);
        }}
        onConfirm={handleSendRequest}
      />
      <Toast
        message={successMessage}
        onDismiss={() => setSuccessMessage(null)}
      />
    </View>
  );
}
