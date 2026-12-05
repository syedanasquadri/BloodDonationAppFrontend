import { isAxiosError } from "axios";
import { useEffect, useRef, useState } from "react";
import { View, Text, Pressable, ScrollView } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getDonors } from "@/api/donors";
import DonorCard from "@/components/DonorCard";
import DonationRequestSheet from "@/components/DonationRequestSheet";
import BloodLoader from "@/components/BloodLoader";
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
import { queryKeys } from "@/lib/query-keys";

const isBloodGroup = (value: string | undefined): value is BloodGroup =>
  BLOOD_GROUPS.some((group) => group.value === value);

const getErrorMessage = (error: unknown): string => {
  if (isAxiosError(error)) {
    const responseMessage = error.response?.data?.message;
    if (typeof responseMessage === "string") return responseMessage;
    if (!error.response) return "Check your connection and try again.";
  }

  return "Unable to load donors. Please try again.";
};

const getRequestErrorMessage = (error: unknown): string => {
  if (isAxiosError(error)) {
    const responseMessage = error.response?.data?.message;
    if (typeof responseMessage === "string") return responseMessage;
    if (!error.response) return "Check your connection and try again.";
  }

  return "We couldn't send the request. Please try again.";
};

export default function Donors() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const {
    bloodGroup: bloodGroupParam,
    locationSource,
    lat: latParam,
    lng: lngParam,
    place,
  } = useLocalSearchParams<{
    bloodGroup?: string | string[];
    locationSource?: string;
    lat?: string;
    lng?: string;
    place?: string;
  }>();
  const bloodGroup = Array.isArray(bloodGroupParam)
    ? bloodGroupParam[0]
    : bloodGroupParam;
  const validBloodGroup = isBloodGroup(bloodGroup) ? bloodGroup : undefined;

  const { user } = useAuth();
  const userCoordsFallbackRef = useRef<{ lat?: number; lng?: number }>({});
  useEffect(() => {
    userCoordsFallbackRef.current =
      user?.latitude != null && user?.longitude != null
        ? { lat: user.latitude, lng: user.longitude }
        : {};
  }, [user]);
  const [userCoords, setUserCoords] = useState<{
    lat?: number;
    lng?: number;
  } | null>(() => {
    // Use exactly the location the user saw on the Find Blood screen.
    if (!locationSource) return null;
    const lat = Number(latParam);
    const lng = Number(lngParam);
    return latParam && lngParam && Number.isFinite(lat) && Number.isFinite(lng)
      ? { lat, lng }
      : {};
  });

  const [selectedDonor, setSelectedDonor] = useState<DonorSearchResult | null>(
    null,
  );
  const [requestError, setRequestError] = useState<string | null>(null);
  const [requestedDonorIds, setRequestedDonorIds] = useState<Set<number>>(
    () => new Set(),
  );
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [broadcastSheetOpen, setBroadcastSheetOpen] = useState(false);
  const [activeBroadcast, setActiveBroadcast] =
    useState<EmergencyBroadcastRecord | null>(null);
  const [requestStatus, setRequestStatus] = useState<"idle" | "sending" | "error">("idle");
  const requestInFlight = useRef(false);

  // Opened without a chosen location: use GPS, then the coordinates saved in the profile
  useEffect(() => {
    if (locationSource) return;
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
      setUserCoords(userCoordsFallbackRef.current);
    };

    void resolveCoordinates();

    return () => {
      active = false;
    };
  }, [locationSource]);

  const donorFilters = {
    bloodGroup: validBloodGroup ?? ("O_POSITIVE" as BloodGroup),
    lat: userCoords?.lat,
    lng: userCoords?.lng,
  };

  const donorsQuery = useQuery({
    queryKey: queryKeys.donors(donorFilters),
    queryFn: ({ signal }) => getDonors(donorFilters, signal),
    enabled: Boolean(validBloodGroup && userCoords !== null),
  });

  const sendRequestMutation = useMutation({
    mutationFn: createDonationRequest,
    onSuccess: (_data, variables) => {
      const donorName = selectedDonor?.name ?? "donor";
      setRequestedDonorIds((previous) =>
        new Set(previous).add(variables.donorId),
      );
      setSelectedDonor(null);
      setRequestError(null);
      setSuccessMessage(`Request sent successfully to ${donorName}.`);
      void queryClient.invalidateQueries({ queryKey: queryKeys.sentRequests });
    },
    onError: (requestFailure) => {
      setRequestError(getRequestErrorMessage(requestFailure));
    },
  });

  const visibleDonors = validBloodGroup ? (donorsQuery.data ?? []) : [];
  const visibleError = !validBloodGroup
    ? "Choose a valid blood group to search for donors."
    : donorsQuery.error
      ? getErrorMessage(donorsQuery.error)
      : null;
  const isLoading =
    Boolean(validBloodGroup) &&
    (userCoords === null || donorsQuery.isPending);
  const visibleSelectedDonor = validBloodGroup ? selectedDonor : null;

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
        setActiveBroadcast(created);
        setBroadcastSheetOpen(false);
        setRequestStatus("idle");
        // Show the new broadcast straight away, then refresh the full list.
        queryClient.setQueryData<EmergencyBroadcastRecord[]>(
          queryKeys.myBroadcasts,
          (previous = []) => [
            created,
            ...previous.filter((broadcast) => broadcast.id !== created.id),
          ],
        );
        void queryClient.invalidateQueries({ queryKey: queryKeys.myBroadcasts });
        router.push({
          pathname: "/broadcast-live",
          params: { id: String(created.id) },
        });
      } catch (requestFailure) {
        setRequestError(getRequestErrorMessage(requestFailure));
        setRequestStatus("error");
      } finally {
        requestInFlight.current = false;
      }
      return;
    }

    if (!visibleSelectedDonor || sendRequestMutation.isPending) return;
    if (requestedDonorIds.has(visibleSelectedDonor.id)) return;

    setRequestError(null);
    await sendRequestMutation
      .mutateAsync({
        donorId: visibleSelectedDonor.id,
        bloodGroup: validBloodGroup,
        hospitalName: details?.hospitalName,
        hospitalCity: details?.hospitalCity,
        urgency: details?.urgency,
      })
      .catch(() => {});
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
        <Text className="mt-2 text-base text-muted">
          Compatible donors for {bloodGroupLabel}
        </Text>
        {locationSource ? (
          <View className="mt-1 flex-row items-center">
            <Text className="flex-shrink text-sm text-muted" numberOfLines={1}>
              {place ? `📍 Near ${place}` : "📍 Not sorted by distance"}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Change search location"
              hitSlop={10}
              className="ml-2"
              onPress={() => router.back()}
            >
              <Text className="text-sm font-bold text-primary">Change</Text>
            </Pressable>
          </View>
        ) : null}
        <View className="h-4" />
        {validBloodGroup && (
          <View className="mb-6 rounded-2xl border border-red-200 bg-red-50/70 p-4">
            <Text className="text-xs font-bold uppercase tracking-wider text-red-700">
              Urgent Need?
            </Text>
            <Text className="mt-1 text-sm leading-5 text-text">
              Alert the 10 nearest matching donors at once. If nobody accepts, we alert 10 more every 5 minutes.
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
                Alert 10 nearest donors
              </Text>
            </Pressable>
            {activeBroadcast && (
              <Pressable
                accessibilityRole="button"
                className="mt-2.5 items-center py-1"
                onPress={() =>
                  router.push({
                    pathname: "/broadcast-live",
                    params: { id: String(activeBroadcast.id) },
                  })
                }
              >
                <Text className="text-xs font-semibold text-primary">
                  View your live search →
                </Text>
              </Pressable>
            )}
          </View>
        )}
        {isLoading && (
          <View className="py-14">
            <BloodLoader message="Finding compatible donors..." />
          </View>
        )}

        {!isLoading && visibleError && (
          <View className="items-center">
            <Text className="mb-3 text-error">{visibleError}</Text>
            <Pressable
              className="rounded-xl bg-primary px-6 py-3"
              onPress={() => void donorsQuery.refetch()}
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
            disabled={sendRequestMutation.isPending || requestInFlight.current}
            onRequest={() => {
              if (
                requestedDonorIds.has(donor.id) ||
                sendRequestMutation.isPending
              )
                return;
              setSelectedDonor(donor);
              setRequestError(null);
            }}
          />
        ))}
      </ScrollView>

      <DonationRequestSheet
        donor={visibleSelectedDonor}
        broadcastBloodGroup={broadcastSheetOpen ? (validBloodGroup ?? null) : null}
        visible={visibleSelectedDonor !== null || broadcastSheetOpen}
        sending={requestStatus === "sending" || sendRequestMutation.isPending}
        error={requestError}
        userCoords={
          userCoords?.lat != null && userCoords?.lng != null
            ? { lat: userCoords.lat, lon: userCoords.lng }
            : null
        }
        onClose={() => {
          if (sendRequestMutation.isPending) return;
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
