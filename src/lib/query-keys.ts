import type { DonorFilters } from "@/types/donorTypes";

export const queryKeys = {
  profile: ["profile"] as const,
  donors: (filters: DonorFilters) => ["donors", filters] as const,
  sentRequests: ["donation-requests", "sent"] as const,
  myBroadcasts: ["donation-requests", "broadcasts"] as const,
  receivedRequests: ["donation-requests", "received"] as const,
  notifications: ["notifications", "list"] as const,
  unreadCount: ["notifications", "unread-count"] as const,
  notificationPreferences: ["notifications", "preferences"] as const,
};
