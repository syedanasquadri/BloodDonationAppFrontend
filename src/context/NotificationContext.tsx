import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
  ReactNode,
} from "react";
import { Platform } from "react-native";
import { io, Socket } from "socket.io-client";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { API_URL } from "@/api/config";
import { useAuth } from "@/context/AuthContext";
import { queryKeys } from "@/lib/query-keys";
import { getAccessToken } from "@/lib/token-storage";
import {
  registerForPushNotificationsAsync,
  setRegisteredPushToken,
} from "@/lib/push-notifications";
import {
  getNotifications,
  getUnreadNotificationCount,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  deleteNotification as apiDeleteNotification,
  registerPushToken,
  removePushToken,
  type NotificationListResponse,
  type NotificationRecord,
} from "@/api/notifications";
import type { EmergencyBroadcastRecord } from "@/api/donationRequests";

interface NotificationContextType {
  notifications: NotificationRecord[];
  unreadCount: number;
  isLoading: boolean;
  isRefreshing: boolean;
  expoPushToken: string | null;
  latestBroadcastUpdate: EmergencyBroadcastRecord | null;
  refreshNotifications: () => Promise<void>;
  markAsRead: (id: number) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  deleteNotification: (id: number) => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType | undefined>(
  undefined,
);

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [expoPushToken, setExpoPushToken] = useState<string | null>(null);
  const [latestBroadcastUpdate, setLatestBroadcastUpdate] =
    useState<EmergencyBroadcastRecord | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const tokenRef = useRef<string | null>(null);

  const notificationsQuery = useQuery({
    queryKey: queryKeys.notifications,
    queryFn: ({ signal }) => getNotifications({ limit: 30 }, signal),
    enabled: isAuthenticated,
  });

  const unreadCountQuery = useQuery({
    queryKey: queryKeys.unreadCount,
    queryFn: ({ signal }) => getUnreadNotificationCount(signal),
    enabled: isAuthenticated,
  });

  const notifications = isAuthenticated
    ? (notificationsQuery.data?.notifications ?? [])
    : [];
  const unreadCount = isAuthenticated ? (unreadCountQuery.data ?? 0) : 0;
  const isLoading = isAuthenticated && notificationsQuery.isPending;
  const isRefreshing =
    isAuthenticated &&
    notificationsQuery.isRefetching &&
    !notificationsQuery.isPending;

  const refreshNotifications = useCallback(async () => {
    if (!isAuthenticated) return;
    await Promise.all([
      notificationsQuery.refetch(),
      unreadCountQuery.refetch(),
    ]);
  }, [isAuthenticated, notificationsQuery, unreadCountQuery]);

  const markAsReadMutation = useMutation({
    mutationFn: markNotificationAsRead,
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.notifications });
      await queryClient.cancelQueries({ queryKey: queryKeys.unreadCount });

      const previousList =
        queryClient.getQueryData<NotificationListResponse>(
          queryKeys.notifications,
        );
      const previousCount = queryClient.getQueryData<number>(
        queryKeys.unreadCount,
      );

      queryClient.setQueryData<NotificationListResponse>(
        queryKeys.notifications,
        (current) =>
          current
            ? {
                ...current,
                notifications: current.notifications.map((n) =>
                  n.id === id ? { ...n, isRead: true } : n,
                ),
              }
            : current,
      );
      queryClient.setQueryData<number>(queryKeys.unreadCount, (count = 0) =>
        Math.max(0, count - 1),
      );

      return { previousList, previousCount };
    },
    onError: (error, id, context) => {
      console.warn(`Failed to mark notification ${id} as read:`, error);
      if (context?.previousList !== undefined) {
        queryClient.setQueryData(queryKeys.notifications, context.previousList);
      }
      if (context?.previousCount !== undefined) {
        queryClient.setQueryData(queryKeys.unreadCount, context.previousCount);
      }
    },
  });

  const markAllAsReadMutation = useMutation({
    mutationFn: markAllNotificationsAsRead,
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: queryKeys.notifications });
      await queryClient.cancelQueries({ queryKey: queryKeys.unreadCount });

      const previousList =
        queryClient.getQueryData<NotificationListResponse>(
          queryKeys.notifications,
        );
      const previousCount = queryClient.getQueryData<number>(
        queryKeys.unreadCount,
      );

      queryClient.setQueryData<NotificationListResponse>(
        queryKeys.notifications,
        (current) =>
          current
            ? {
                ...current,
                notifications: current.notifications.map((n) => ({
                  ...n,
                  isRead: true,
                })),
              }
            : current,
      );
      queryClient.setQueryData<number>(queryKeys.unreadCount, 0);

      return { previousList, previousCount };
    },
    onError: (error, _vars, context) => {
      console.warn("Failed to mark all as read:", error);
      if (context?.previousList !== undefined) {
        queryClient.setQueryData(queryKeys.notifications, context.previousList);
      }
      if (context?.previousCount !== undefined) {
        queryClient.setQueryData(queryKeys.unreadCount, context.previousCount);
      }
    },
  });

  const deleteNotificationMutation = useMutation({
    mutationFn: apiDeleteNotification,
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.notifications });
      await queryClient.cancelQueries({ queryKey: queryKeys.unreadCount });

      const previousList =
        queryClient.getQueryData<NotificationListResponse>(
          queryKeys.notifications,
        );
      const previousCount = queryClient.getQueryData<number>(
        queryKeys.unreadCount,
      );

      const target = previousList?.notifications.find((n) => n.id === id);
      queryClient.setQueryData<NotificationListResponse>(
        queryKeys.notifications,
        (current) =>
          current
            ? {
                ...current,
                notifications: current.notifications.filter((n) => n.id !== id),
                total: Math.max(0, current.total - 1),
              }
            : current,
      );
      if (target && !target.isRead) {
        queryClient.setQueryData<number>(queryKeys.unreadCount, (count = 0) =>
          Math.max(0, count - 1),
        );
      }

      return { previousList, previousCount };
    },
    onError: (error, id, context) => {
      console.warn(`Failed to delete notification ${id}:`, error);
      if (context?.previousList !== undefined) {
        queryClient.setQueryData(queryKeys.notifications, context.previousList);
      }
      if (context?.previousCount !== undefined) {
        queryClient.setQueryData(queryKeys.unreadCount, context.previousCount);
      }
    },
  });

  const markAsRead = useCallback(
    async (id: number) => {
      await markAsReadMutation.mutateAsync(id).catch(() => {});
    },
    [markAsReadMutation],
  );

  const markAllAsRead = useCallback(async () => {
    await markAllAsReadMutation.mutateAsync().catch(() => {});
  }, [markAllAsReadMutation]);

  const deleteNotification = useCallback(
    async (id: number) => {
      await deleteNotificationMutation.mutateAsync(id).catch(() => {});
    },
    [deleteNotificationMutation],
  );

  // Handle deep linking from notification interaction
  const handleNotificationNavigation = useCallback(
    (response: Notifications.NotificationResponse) => {
      const data = response.notification.request.content.data;
      if (data && typeof data.link === "string" && data.link.startsWith("/")) {
        try {
          router.push(data.link as any);
        } catch (err) {
          console.warn("Navigation from notification failed:", err);
        }
      }
    },
    [router],
  );

  // Push notifications registration & lifecycle
  useEffect(() => {
    if (!isAuthenticated) {
      // User logged out: clean up push token if registered
      if (tokenRef.current) {
        removePushToken(tokenRef.current).catch(() => {});
        tokenRef.current = null;
        setExpoPushToken(null);
      }
      return;
    }

    if (Platform.OS === "web") {
      return;
    }

    let isMounted = true;

    // 1. Register for push notifications
    registerForPushNotificationsAsync().then((token) => {
      if (!isMounted || !token) return;

      tokenRef.current = token;
      setExpoPushToken(token);
      setRegisteredPushToken(token);

      registerPushToken(token, Platform.OS).catch((err) => {
        console.warn("Failed to register push token with backend:", err);
      });
    });

    // 2. Check for cold-start notification click
    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (isMounted && response) {
        handleNotificationNavigation(response);
      }
    });

    // 3. Foreground notification listener
    const notificationListener =
      Notifications.addNotificationReceivedListener(() => {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.unreadCount,
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.notifications,
        });
      });

    // 4. Background/app-opened notification response listener
    const responseListener =
      Notifications.addNotificationResponseReceivedListener((response) => {
        handleNotificationNavigation(response);
      });

    return () => {
      isMounted = false;
      notificationListener.remove();
      responseListener.remove();
    };
  }, [isAuthenticated, handleNotificationNavigation, queryClient]);

  // Socket.IO lifecycle
  useEffect(() => {
    if (!isAuthenticated) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      return;
    }

    let isMounted = true;

    const setupSocket = async () => {
      const token = await getAccessToken();
      if (!isMounted || !token || !API_URL) return;

      // Disconnect existing socket to prevent duplicates
      if (socketRef.current) {
        socketRef.current.disconnect();
      }

      const socket = io(API_URL, {
        auth: { token },
        transports: ["websocket", "polling"],
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 2000,
      });

      socket.on("connect", () => {
        // Connected to user room
      });

      // Listen for incoming new notification
      socket.on(
        "notification:new",
        (payload: { notification: NotificationRecord; unreadCount: number }) => {
          if (!isMounted) return;

          queryClient.setQueryData<NotificationListResponse>(
            queryKeys.notifications,
            (current) => {
              const existing = current?.notifications ?? [];
              if (existing.some((n) => n.id === payload.notification.id)) {
                return current;
              }
              return {
                notifications: [payload.notification, ...existing],
                total: (current?.total ?? existing.length) + 1,
              };
            },
          );

          if (typeof payload.unreadCount === "number") {
            queryClient.setQueryData<number>(
              queryKeys.unreadCount,
              payload.unreadCount,
            );
          } else {
            queryClient.setQueryData<number>(
              queryKeys.unreadCount,
              (c = 0) => c + 1,
            );
          }
        },
      );

      // Listen for unread count updates
      socket.on(
        "notification:unread_count",
        (payload: { unreadCount: number }) => {
          if (isMounted && typeof payload.unreadCount === "number") {
            queryClient.setQueryData<number>(
              queryKeys.unreadCount,
              payload.unreadCount,
            );
          }
        },
      );

      // Listen for emergency broadcast wave updates
      socket.on(
        "broadcast:updated",
        (payload: { broadcast?: EmergencyBroadcastRecord }) => {
          if (isMounted && payload?.broadcast) {
            setLatestBroadcastUpdate(payload.broadcast);
          }
        },
      );

      socket.on("connect_error", async (error) => {
        console.warn("[Socket.IO] Connection error:", error.message);

        // If access token expired, trigger token refresh via apiClient and reconnect
        if (
          error.message.includes("jwt expired") ||
          error.message.includes("Authentication error") ||
          error.message.includes("Invalid token")
        ) {
          try {
            await getUnreadNotificationCount();
            const freshToken = await getAccessToken();
            if (freshToken && socketRef.current) {
              socketRef.current.auth = { token: freshToken };
              socketRef.current.connect();
            }
          } catch (refreshErr) {
            console.warn("[Socket.IO] Re-authentication failed:", refreshErr);
          }
        }
      });

      socketRef.current = socket;
    };

    void setupSocket();

    return () => {
      isMounted = false;
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
  }, [isAuthenticated, queryClient]);

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        isLoading,
        isRefreshing,
        expoPushToken,
        latestBroadcastUpdate,
        refreshNotifications,
        markAsRead,
        markAllAsRead,
        deleteNotification,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error(
      "useNotifications must be used within a NotificationProvider",
    );
  }
  return context;
}
