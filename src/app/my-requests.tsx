import { isAxiosError } from "axios";
import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import {
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  cancelEmergencyBroadcast,
  closeEmergencyBroadcast,
  getSentDonationRequests,
  setBroadcastOutcome,
  setRequestOutcome,
} from "@/api/donationRequests";
import type {
  BroadcastStatus,
  DonationRequestStatus,
  EmergencyBroadcastRecord,
  RequestOutcome,
  SentDonationRequest,
  UrgencyLevel,
} from "@/api/donationRequests";
import FollowUpCard from "@/components/FollowUpCard";
import { getBloodGroupLabel } from "@/constants/bloodGroups";
import BloodLoader from "@/components/BloodLoader";
import { useMyBroadcasts } from "@/hooks/use-my-broadcasts";
import { formatBroadcastStatus } from "@/lib/broadcastFormat";
import { queryKeys } from "@/lib/query-keys";

const getErrorMessage = (error: unknown): string => {
  if (isAxiosError(error)) {
    const responseMessage = error.response?.data?.message;
    if (typeof responseMessage === "string") return responseMessage;
    if (!error.response) return "Check your connection and try again.";
  }

  return "Unable to load your requests. Please try again.";
};

const getStatusStyle = (status: DonationRequestStatus) => {
  switch (status) {
    case "PENDING":
      return { badge: "bg-amber-50", text: "text-warning" };
    case "ACCEPTED":
      return { badge: "bg-green-50", text: "text-success" };
    case "REJECTED":
    case "CANCELLED":
      return { badge: "bg-red-50", text: "text-error" };
    case "EXPIRED":
      return { badge: "bg-gray-100", text: "text-muted" };
  }
};

const getUrgencyStyle = (urgency?: UrgencyLevel) => {
  switch (urgency) {
    case "CRITICAL":
      return {
        label: "Critical",
        badge: "bg-red-50 border border-red-200",
        text: "text-red-700",
      };
    case "SCHEDULED":
      return {
        label: "Scheduled",
        badge: "bg-blue-50 border border-blue-200",
        text: "text-blue-700",
      };
    case "WITHIN_24H":
    default:
      return {
        label: "Within 24h",
        badge: "bg-amber-50 border border-amber-200",
        text: "text-amber-700",
      };
  }
};

const formatDate = (value: string): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

const handleCall = async (phone: string) => {
  const cleaned = phone.replace(/[^\d+]/g, "");
  if (!cleaned) {
    Alert.alert("Invalid Phone Number", "No valid phone number found to call.");
    return;
  }
  const url = `tel:${cleaned}`;
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert(
      "Unable to make a call",
      `Could not open the phone dialer. Please dial ${phone} directly.`,
    );
  }
};

const handleWhatsApp = async (phone: string) => {
  let digitsOnly = phone.replace(/\D/g, "");
  if (digitsOnly.length === 10) {
    digitsOnly = `91${digitsOnly}`;
  }
  if (!digitsOnly) {
    Alert.alert("Invalid Phone Number", "No valid phone number found for WhatsApp.");
    return;
  }
  const url = `https://wa.me/${digitsOnly}`;
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert(
      "Unable to open WhatsApp",
      "Could not open WhatsApp. Please ensure WhatsApp is installed on your device.",
    );
  }
};

const getBroadcastStatusStyle = (status: BroadcastStatus) => {
  switch (status) {
    case "PENDING":
      return { badge: "bg-red-50 border border-red-200", text: "text-red-700" };
    case "ACCEPTED":
      return { badge: "bg-green-50", text: "text-success" };
    case "CANCELLED":
    case "EXHAUSTED":
      return { badge: "bg-amber-50", text: "text-warning" };
    case "EXPIRED":
      return { badge: "bg-gray-100", text: "text-muted" };
  }
};

const REQUEST_STATUS_LABELS: Record<DonationRequestStatus, string> = {
  PENDING: "Waiting",
  ACCEPTED: "Accepted",
  REJECTED: "Declined",
  CANCELLED: "Cancelled",
  EXPIRED: "No reply",
};

const BROADCAST_STATUS_LABELS: Record<BroadcastStatus, string> = {
  PENDING: "Searching",
  ACCEPTED: "Donor found",
  CANCELLED: "Cancelled",
  EXHAUSTED: "Waiting for donors",
  EXPIRED: "Closed",
};

export default function MyRequestsScreen() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [cancellingBroadcastId, setCancellingBroadcastId] = useState<
    number | null
  >(null);
  const [closingBroadcastId, setClosingBroadcastId] = useState<number | null>(
    null,
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const {
    data: requests = [],
    isPending,
    isRefetching,
    isFetched,
    error: queryError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.sentRequests,
    queryFn: ({ signal }) => getSentDonationRequests(signal),
  });
  const broadcastsQuery = useMyBroadcasts();
  const broadcasts = broadcastsQuery.data ?? [];
  const refreshing = (isRefetching || broadcastsQuery.isRefetching) && !isPending;
  const isFetching = isPending || isRefetching || broadcastsQuery.isPending || broadcastsQuery.isRefetching;
  const error = queryError || broadcastsQuery.error
    ? getErrorMessage(queryError ?? broadcastsQuery.error)
    : null;

  const hasPendingBroadcast = broadcasts.some((b) => b.status === "PENDING");
  useEffect(() => {
    if (!hasPendingBroadcast) return;
    setNowMs(Date.now());
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, [hasPendingBroadcast]);

  const handleCancelBroadcast = async (id: number) => {
    if (cancellingBroadcastId !== null) return;
    setCancellingBroadcastId(id);
    try {
      const cancelled = await cancelEmergencyBroadcast(id);
      queryClient.setQueryData<EmergencyBroadcastRecord[]>(queryKeys.myBroadcasts, (prev = []) =>
        prev.map((b) => (b.id === cancelled.id ? cancelled : b)),
      );
    } catch (cancelErr) {
      Alert.alert("Unable to cancel request", getErrorMessage(cancelErr));
    } finally {
      setCancellingBroadcastId(null);
    }
  };

  const answerBroadcastFollowUp = async (id: number, outcome: RequestOutcome) => {
    const updated = await setBroadcastOutcome(id, outcome);
    queryClient.setQueryData<EmergencyBroadcastRecord[]>(queryKeys.myBroadcasts, (prev = []) =>
      prev.map((b) => (b.id === updated.id ? updated : b)),
    );
  };

  const answerRequestFollowUp = async (id: number, outcome: RequestOutcome) => {
    await setRequestOutcome(id, outcome);
    queryClient.setQueryData<SentDonationRequest[]>(queryKeys.sentRequests, (prev = []) =>
      prev.map((r) => (r.id === id ? { ...r, outcome } : r)),
    );
  };

  const confirmCancelBroadcast = (id: number) => {
    if (cancellingBroadcastId !== null) return;
    Alert.alert(
      "Cancel this request?",
      "Donors will no longer be able to accept it.",
      [
        { text: "Keep request", style: "cancel" },
        {
          text: "Yes, cancel",
          style: "destructive",
          onPress: () => void handleCancelBroadcast(id),
        },
      ],
    );
  };

  const closeBroadcast = async (id: number) => {
    setClosingBroadcastId(id);
    try {
      const closed = await closeEmergencyBroadcast(id);
      queryClient.setQueryData<EmergencyBroadcastRecord[]>(queryKeys.myBroadcasts, (prev = []) =>
        prev.map((b) => (b.id === closed.id ? closed : b)),
      );
    } catch (closeErr) {
      Alert.alert("Unable to Close Request", getErrorMessage(closeErr));
    } finally {
      setClosingBroadcastId(null);
    }
  };

  const confirmCloseBroadcast = (id: number) => {
    if (closingBroadcastId !== null) return;
    Alert.alert(
      "Close this request?",
      "Only do this once a donor has confirmed they are coming. Donors who haven't answered yet will be told you found someone.",
      [
        { text: "Not yet", style: "cancel" },
        { text: "Close request", onPress: () => void closeBroadcast(id) },
      ],
    );
  };

  const refreshRequests = () => {
    if (isFetching) return;
    void refetch();
    void broadcastsQuery.refetch();
  };

  return (
    <ScrollView
      className="flex-1 bg-[#FAF8F5]"
      contentContainerClassName="px-5 pb-10 pt-16"
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={refreshRequests} />
      }
    >
      <View className="mb-6 flex-row items-center justify-between">
        <View className="mr-3 flex-1">
          <Text className="text-3xl font-bold text-text">My Requests</Text>
          <Text className="mt-2 text-base text-muted">
            Track the requests you've sent
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refresh my requests"
          className="rounded-xl border border-border bg-white px-4 py-3"
          onPress={refreshRequests}
          disabled={isFetching}
        >
          <Text className="font-semibold text-primary">
            {refreshing ? "Refreshing..." : "Refresh"}
          </Text>
        </Pressable>
      </View>

      {isFetching && requests.length === 0 && broadcasts.length === 0 && (
        <View className="py-14">
          <BloodLoader
            message={isFetched ? "Refreshing requests..." : "Loading your requests..."}
          />
        </View>
      )}

      {!isFetching && error && (
        <View className="items-center rounded-2xl border border-border bg-white p-6">
          <Text className="mb-4 text-center text-error">{error}</Text>
          <Pressable
            className="rounded-xl bg-primary px-6 py-3"
            onPress={refreshRequests}
            disabled={refreshing}
          >
            <Text className="font-bold text-white">Retry</Text>
          </Pressable>
        </View>
      )}

      {!isFetching &&
        !error &&
        requests.length === 0 &&
        broadcasts.length === 0 && (
        <View className="items-center rounded-2xl border border-border bg-white px-6 py-10">
          <Text className="text-lg font-bold text-text">No sent requests yet</Text>
          <Text className="mt-2 text-center text-muted">
            Requests you send to donors will appear here.
          </Text>
        </View>
      )}

      {broadcasts.length > 0 && (
        <View className="mb-6">
          <Text className="mb-3 text-lg font-bold text-text">
            Emergency requests
          </Text>
          {broadcasts.map((broadcast) => {
            const statusStyle = getBroadcastStatusStyle(broadcast.status);
            const urgencyStyle = getUrgencyStyle(broadcast.urgency);
            const statusText = formatBroadcastStatus(broadcast, nowMs);
            const acceptedDonors =
              broadcast.status === "ACCEPTED"
                ? (broadcast.acceptedDonors ??
                  (broadcast.acceptedDonor ? [broadcast.acceptedDonor] : []))
                : [];
            const pendingCount = broadcast.pendingCount ?? 0;
            const hasHospital = Boolean(
              broadcast.hospitalName || broadcast.hospitalCity,
            );

            return (
              <View
                key={`broadcast-${broadcast.id}`}
                className="mb-4 rounded-2xl border border-red-200 bg-white p-5"
              >
                <View className="mb-3 flex-row items-start justify-between">
                  <View className="mr-3 flex-1">
                    <Text className="text-lg font-bold text-text">
                      Emergency request
                    </Text>
                    <Text className="mt-1 text-sm font-medium text-primary">
                      {statusText}
                    </Text>
                  </View>
                  <View className="items-end gap-1.5">
                    <View
                      className={`rounded-full px-2.5 py-1 ${urgencyStyle.badge}`}
                    >
                      <Text className={`text-[11px] font-bold ${urgencyStyle.text}`}>
                        {urgencyStyle.label}
                      </Text>
                    </View>
                    <View
                      className={`rounded-full px-3 py-1.5 ${statusStyle.badge}`}
                    >
                      <Text className={`text-xs font-bold ${statusStyle.text}`}>
                        {BROADCAST_STATUS_LABELS[broadcast.status]}
                      </Text>
                    </View>
                  </View>
                </View>

                <View className="flex-row items-center justify-between rounded-xl bg-background px-4 py-3">
                  <View>
                    <Text className="text-sm text-muted">Requested blood group</Text>
                    <Text className="mt-1 text-xl font-bold text-primary">
                      {getBloodGroupLabel(broadcast.bloodGroup)}
                    </Text>
                  </View>
                  <View className="items-end">
                    <Text className="text-xs text-muted">Donors alerted</Text>
                    <Text className="mt-1 text-base font-bold text-text">
                      {broadcast.notifiedCount}
                    </Text>
                  </View>
                </View>

                {hasHospital ? (
                  <View className="mt-3 flex-row items-center rounded-xl border border-border/70 bg-[#FAF8F5] p-3">
                    <Text className="mr-2.5 text-base">🏥</Text>
                    <View className="flex-1">
                      {broadcast.hospitalName ? (
                        <Text className="text-sm font-bold text-text">
                          {broadcast.hospitalName}
                        </Text>
                      ) : null}
                      {broadcast.hospitalCity ? (
                        <Text className="text-xs text-muted">
                          {broadcast.hospitalCity}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ) : null}

                {broadcast.status === "PENDING" ? (
                  <Pressable
                    accessibilityRole="button"
                    className="mt-4 h-11 items-center justify-center rounded-xl bg-primary active:opacity-85"
                    onPress={() =>
                      router.push({
                        pathname: "/broadcast-live",
                        params: { id: String(broadcast.id) },
                      })
                    }
                  >
                    <Text className="font-bold text-white">View live search</Text>
                  </Pressable>
                ) : null}

                {broadcast.status === "PENDING" ||
                broadcast.status === "EXHAUSTED" ? (
                  <Pressable
                    accessibilityRole="button"
                    className="mt-4 h-11 items-center justify-center rounded-xl border border-red-200 bg-red-50 active:opacity-80"
                    onPress={() => confirmCancelBroadcast(broadcast.id)}
                    disabled={cancellingBroadcastId === broadcast.id}
                  >
                    <Text className="font-bold text-red-700">
                      {cancellingBroadcastId === broadcast.id
                        ? "Cancelling..."
                        : "Cancel request"}
                    </Text>
                  </Pressable>
                ) : null}

                {acceptedDonors.map((donor) => {
                  const phone = donor.phone;
                  return (
                    <View
                      key={donor.id}
                      className="mt-4 rounded-xl border border-green-200 bg-green-50/70 p-3.5"
                    >
                      <Text className="text-xs font-semibold uppercase tracking-wider text-green-800">
                        Accepted Donor · {donor.name}
                      </Text>
                      {phone ? (
                        <>
                          <Text className="mt-1 text-base font-bold text-text">
                            {phone}
                          </Text>
                          <View className="mt-3 flex-row gap-2.5">
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Call ${donor.name}`}
                              className="flex-1 flex-row items-center justify-center rounded-xl bg-primary py-2.5 active:opacity-80"
                              onPress={() => void handleCall(phone)}
                            >
                              <Text className="font-bold text-white">📞 Call</Text>
                            </Pressable>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`WhatsApp ${donor.name}`}
                              className="flex-1 flex-row items-center justify-center rounded-xl bg-[#25D366] py-2.5 active:opacity-80"
                              onPress={() => void handleWhatsApp(phone)}
                            >
                              <Text className="font-bold text-white">
                                💬 WhatsApp
                              </Text>
                            </Pressable>
                          </View>
                        </>
                      ) : null}
                    </View>
                  );
                })}

                {broadcast.status === "ACCEPTED" && pendingCount > 0 ? (
                  <View className="mt-4">
                    <Text className="text-sm leading-5 text-muted">
                      {pendingCount} more {pendingCount === 1 ? "donor" : "donors"} can
                      still accept. Close the request once a donor has confirmed.
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      className="mt-3 h-11 items-center justify-center rounded-xl border border-green-300 bg-white active:opacity-80"
                      onPress={() => confirmCloseBroadcast(broadcast.id)}
                      disabled={closingBroadcastId !== null}
                    >
                      <Text className="font-bold text-green-800">
                        {closingBroadcastId === broadcast.id
                          ? "Closing..."
                          : "Donor confirmed, close request"}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}

                {broadcast.status === "ACCEPTED" || broadcast.status === "EXHAUSTED" ? (
                  <FollowUpCard
                    outcome={broadcast.outcome}
                    stopsSearch={broadcast.status === "EXHAUSTED" || pendingCount > 0}
                    onAnswer={(outcome) => answerBroadcastFollowUp(broadcast.id, outcome)}
                  />
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      {requests.map((request) => {
        const statusStyle = getStatusStyle(request.status);
        const urgencyStyle = getUrgencyStyle(request.urgency);
        const hasHospitalDetails = Boolean(request.hospitalName || request.hospitalCity);
        const createdAt = formatDate(request.createdAt);
        const donorName = request.donor?.name ?? `Donor #${request.donorId}`;
        const location = [request.donor?.city, request.donor?.state]
          .map((part) => part?.trim())
          .filter((part): part is string => Boolean(part))
          .join(", ");
        const isAccepted = request.status === "ACCEPTED";
        const phone = isAccepted ? request.donor?.phone : null;

        return (
          <View
            key={request.id}
            className="mb-4 rounded-2xl border border-border bg-white p-5"
          >
            <View className="mb-4 flex-row items-start justify-between">
              <View className="mr-3 flex-1">
                <Text className="text-lg font-bold text-text">
                  {donorName}
                </Text>
                <Text className="mt-1 text-sm text-muted">
                  {location ? location : `Request #${request.id}`}
                </Text>
              </View>
              <View className="flex-row items-center gap-1.5">
                <View className={`rounded-full px-2.5 py-1 ${urgencyStyle.badge}`}>
                  <Text className={`text-[11px] font-bold ${urgencyStyle.text}`}>
                    {urgencyStyle.label}
                  </Text>
                </View>
                <View className={`rounded-full px-3 py-1.5 ${statusStyle.badge}`}>
                  <Text className={`text-xs font-bold ${statusStyle.text}`}>
                    {REQUEST_STATUS_LABELS[request.status]}
                  </Text>
                </View>
              </View>
            </View>

            <View className="flex-row items-center justify-between rounded-xl bg-background px-4 py-3">
              <View>
                <Text className="text-sm text-muted">Requested blood group</Text>
                <Text className="mt-1 text-xl font-bold text-primary">
                  {getBloodGroupLabel(request.bloodGroup)}
                </Text>
              </View>
              {createdAt ? (
                <View className="ml-3 flex-1 items-end">
                  <Text className="text-xs text-muted">Sent</Text>
                  <Text className="mt-1 text-right text-sm font-medium text-text">
                    {createdAt}
                  </Text>
                </View>
              ) : null}
            </View>

            {hasHospitalDetails ? (
              <View className="mt-3 flex-row items-center rounded-xl border border-border/70 bg-[#FAF8F5] p-3">
                <Text className="mr-2.5 text-base">🏥</Text>
                <View className="flex-1">
                  {request.hospitalName ? (
                    <Text className="text-sm font-bold text-text">
                      {request.hospitalName}
                    </Text>
                  ) : null}
                  {request.hospitalCity ? (
                    <Text className="text-xs text-muted">
                      {request.hospitalCity}
                    </Text>
                  ) : null}
                </View>
              </View>
            ) : null}

            {isAccepted && phone ? (
              <View className="mt-4 rounded-xl border border-green-200 bg-green-50/70 p-3.5">
                <Text className="text-xs font-semibold uppercase tracking-wider text-green-800">
                  Donor Contact Details
                </Text>
                <Text className="mt-1 text-base font-bold text-text">
                  {phone}
                </Text>
                <View className="mt-3 flex-row gap-2.5">
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Call ${donorName}`}
                    className="flex-1 flex-row items-center justify-center rounded-xl bg-primary py-2.5 active:opacity-80"
                    onPress={() => void handleCall(phone)}
                  >
                    <Text className="font-bold text-white">📞 Call</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`WhatsApp ${donorName}`}
                    className="flex-1 flex-row items-center justify-center rounded-xl bg-[#25D366] py-2.5 active:opacity-80"
                    onPress={() => void handleWhatsApp(phone)}
                  >
                    <Text className="font-bold text-white">💬 WhatsApp</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {isAccepted ? (
              <FollowUpCard
                outcome={request.outcome}
                onAnswer={(outcome) => answerRequestFollowUp(request.id, outcome)}
              />
            ) : null}
          </View>
        );
      })}
    </ScrollView>
  );
}
