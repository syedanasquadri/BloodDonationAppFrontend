import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getMyBroadcasts,
  type EmergencyBroadcastRecord,
} from "@/api/donationRequests";
import { useNotifications } from "@/context/NotificationContext";
import { queryKeys } from "@/lib/query-keys";

const isNewer = (
  next: EmergencyBroadcastRecord,
  current: EmergencyBroadcastRecord,
): boolean =>
  new Date(next.updatedAt).getTime() >= new Date(current.updatedAt).getTime();

/**
 * The user's broadcasts, kept up to date by live socket updates. Pass
 * `refetchIntervalMs` to also poll, in case the live connection drops.
 */
export function useMyBroadcasts(refetchIntervalMs?: number) {
  const queryClient = useQueryClient();
  const { latestBroadcastUpdate } = useNotifications();

  useEffect(() => {
    if (!latestBroadcastUpdate) return;
    queryClient.setQueryData<EmergencyBroadcastRecord[]>(
      queryKeys.myBroadcasts,
      (previous) => {
        // Nothing loaded yet: the first fetch will include this update.
        if (!previous) return previous;
        if (!previous.some((b) => b.id === latestBroadcastUpdate.id)) {
          return [latestBroadcastUpdate, ...previous];
        }
        return previous.map((b) =>
          b.id === latestBroadcastUpdate.id && isNewer(latestBroadcastUpdate, b)
            ? latestBroadcastUpdate
            : b,
        );
      },
    );
  }, [latestBroadcastUpdate, queryClient]);

  return useQuery({
    queryKey: queryKeys.myBroadcasts,
    queryFn: ({ signal }) => getMyBroadcasts(signal),
    refetchInterval: refetchIntervalMs ?? false,
  });
}
