import { isAxiosError } from "axios";
import { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  cancelEmergencyBroadcast,
  type EmergencyBroadcastRecord,
} from "@/api/donationRequests";
import BloodLoader from "@/components/BloodLoader";
import BroadcastRadar from "@/components/BroadcastRadar";
import { getBloodGroupLabel } from "@/constants/bloodGroups";
import { useMyBroadcasts } from "@/hooks/use-my-broadcasts";
import { formatRemainingCountdown } from "@/lib/broadcastFormat";
import { queryKeys } from "@/lib/query-keys";

const WAVE_INTERVAL_MS = 5 * 60 * 1000;
const POLL_INTERVAL_MS = 15_000;

const getCancelErrorMessage = (error: unknown): string => {
  const message = isAxiosError(error) ? error.response?.data?.message : null;
  return typeof message === "string"
    ? message
    : "Check your connection and try again.";
};

const getHeading = (
  broadcast: EmergencyBroadcastRecord,
): { title: string; subtitle: string } => {
  const acceptedDonors =
    broadcast.acceptedDonors ??
    (broadcast.acceptedDonor ? [broadcast.acceptedDonor] : []);

  switch (broadcast.status) {
    case "PENDING":
      return {
        title: "Finding a donor…",
        subtitle: "We'll notify you as soon as someone accepts.",
      };
    case "ACCEPTED":
      return {
        title:
          acceptedDonors.length > 1
            ? `${acceptedDonors.length} donors accepted!`
            : `${acceptedDonors[0]?.name ?? "A donor"} accepted!`,
        subtitle: "Call them now to confirm they are coming.",
      };
    case "EXHAUSTED":
      return {
        title: "All nearby donors alerted",
        subtitle:
          "We have alerted the nearest available donors. They can still accept.",
      };
    case "EXPIRED":
      return {
        title: "Request closed",
        subtitle: "No donor accepted within 2 days. You can start a new request.",
      };
    case "CANCELLED":
      return {
        title: "Request cancelled",
        subtitle: "Donors can no longer accept this request.",
      };
  }
};

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-1 items-center px-1">
      <Text className="text-xl font-bold text-text">{value}</Text>
      <Text className="mt-0.5 text-center text-xs text-muted">{label}</Text>
    </View>
  );
}

export default function BroadcastLiveScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ id?: string }>();
  const broadcastId = Number(params.id);

  const { data, isPending, isFetching, refetch } = useMyBroadcasts(POLL_INTERVAL_MS);
  const broadcast = data?.find((item) => item.id === broadcastId);
  const searching = broadcast?.status === "PENDING";

  const [cancelling, setCancelling] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!searching) return;
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [searching]);

  const openMyRequests = () => router.dismissTo("/my-requests");

  const cancelBroadcast = async () => {
    setCancelling(true);
    try {
      const cancelled = await cancelEmergencyBroadcast(broadcastId);
      queryClient.setQueryData<EmergencyBroadcastRecord[]>(
        queryKeys.myBroadcasts,
        (previous) =>
          previous?.map((item) => (item.id === cancelled.id ? cancelled : item)),
      );
    } catch (error) {
      Alert.alert("Unable to cancel", getCancelErrorMessage(error));
      void refetch();
    } finally {
      setCancelling(false);
    }
  };

  const confirmCancel = () => {
    Alert.alert(
      "Cancel this request?",
      "Donors will no longer be able to accept your request.",
      [
        { text: "Keep searching", style: "cancel" },
        {
          text: "Yes, cancel",
          style: "destructive",
          onPress: () => void cancelBroadcast(),
        },
      ],
    );
  };

  if (!broadcast) {
    return (
      <SafeAreaView className="flex-1 bg-[#FAF8F5] px-5">
        {isPending || isFetching ? (
          <BloodLoader fill message="Loading your request..." />
        ) : (
          <View className="flex-1 items-center justify-center">
            <Text className="text-center text-base text-muted">
              We couldn&apos;t load this request.
            </Text>
            <Pressable
              accessibilityRole="button"
              className="mt-4 rounded-xl bg-primary px-6 py-3"
              onPress={() => void refetch()}
            >
              <Text className="font-bold text-white">Retry</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              className="mt-2 px-6 py-3"
              onPress={openMyRequests}
            >
              <Text className="font-semibold text-primary">Go to My Requests</Text>
            </Pressable>
          </View>
        )}
      </SafeAreaView>
    );
  }

  const { title, subtitle } = getHeading(broadcast);
  const remainingMs = broadcast.nextWaveAt
    ? Math.max(0, new Date(broadcast.nextWaveAt).getTime() - nowMs)
    : 0;
  const remainingPercent = Math.min(100, (remainingMs / WAVE_INTERVAL_MS) * 100);
  const countdown = formatRemainingCountdown(broadcast.nextWaveAt, nowMs);
  const hospital = [broadcast.hospitalName, broadcast.hospitalCity]
    .filter(Boolean)
    .join(", ");

  return (
    <SafeAreaView className="flex-1 bg-[#FAF8F5]" edges={["top", "bottom"]}>
      <ScrollView
        className="flex-1"
        contentContainerClassName="grow px-5 pb-6 pt-5"
        showsVerticalScrollIndicator={false}
      >
        <Text className="text-center text-xs font-bold uppercase tracking-wider text-primary">
          Emergency request · {getBloodGroupLabel(broadcast.bloodGroup)}
        </Text>
        <Text
          accessibilityLiveRegion="polite"
          className={`mt-2 text-center text-2xl font-bold ${
            broadcast.status === "ACCEPTED" ? "text-success" : "text-text"
          }`}
        >
          {title}
        </Text>
        <Text className="mt-1 text-center text-sm leading-5 text-muted">
          {subtitle}
        </Text>

        <View className="my-5 items-center">
          <BroadcastRadar
            currentWave={broadcast.currentWave}
            notifiedCount={broadcast.notifiedCount}
            searching={searching}
          />
        </View>

        <View className="flex-row rounded-2xl border border-border bg-white px-2 py-4">
          <Stat
            label={broadcast.notifiedCount === 1 ? "donor alerted" : "donors alerted"}
            value={String(broadcast.notifiedCount)}
          />
          {broadcast.radiusKm != null ? (
            <Stat label="search radius" value={`${broadcast.radiusKm} km`} />
          ) : null}
        </View>

        {searching ? (
          <View className="mt-3 rounded-2xl border border-border bg-white p-4">
            <View className="flex-row items-center justify-between">
              <Text className="mr-3 flex-1 text-sm leading-5 text-text">
                {remainingMs > 0
                  ? "If nobody accepts, we'll widen the search to the next 10 donors in"
                  : "Widening the search to more donors…"}
              </Text>
              {remainingMs > 0 && countdown ? (
                <Text
                  className="text-2xl font-bold text-primary"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {countdown}
                </Text>
              ) : (
                <BloodLoader size={26} />
              )}
            </View>
            <View className="mt-3 h-1.5 overflow-hidden rounded-full bg-red-100">
              <View
                className="h-full rounded-full bg-primary"
                style={{ width: `${remainingPercent}%` }}
              />
            </View>
          </View>
        ) : null}

        {hospital ? (
          <Text className="mt-4 text-center text-sm text-muted">🏥 {hospital}</Text>
        ) : null}

        <View className="mt-auto pt-6">
          <Pressable
            accessibilityRole="button"
            className="h-12 items-center justify-center rounded-xl bg-primary active:opacity-85"
            onPress={openMyRequests}
          >
            <Text className="font-bold text-white">
              {broadcast.status === "ACCEPTED"
                ? "View donor contact details"
                : "Go to My Requests"}
            </Text>
          </Pressable>
          {searching ? (
            <>
              <Text className="mt-2 text-center text-xs text-muted">
                The search keeps running even if you leave this screen.
              </Text>
              <Pressable
                accessibilityRole="button"
                className="mt-1 h-12 items-center justify-center rounded-xl"
                onPress={confirmCancel}
                disabled={cancelling}
              >
                <Text className="font-semibold text-red-700">
                  {cancelling ? "Cancelling..." : "Cancel request"}
                </Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
