import { apiClient } from "./client";

export interface AuthUserSummary {
  id: number;
  name: string | null;
  phone: string | null;
  email: string | null;
  bloodGroup: string | null;
  isAvailable: boolean;
  city: string | null;
  phoneVerified: boolean;
}

export interface AuthResponse {
  token?: string;
  accessToken: string;
  refreshToken: string;
  needsOnboarding: boolean;
  user: AuthUserSummary;
}

export interface GoogleAuthPayload {
  idToken: string;
}

export const loginWithGoogle = async (
  payload: GoogleAuthPayload,
): Promise<AuthResponse> => {
  const response = await apiClient.post<AuthResponse>(
    "/api/auth/google",
    payload,
  );

  return response.data;
};

export const logoutSession = async (
  refreshToken: string,
  pushToken?: string | null,
): Promise<void> => {
  // Sending the push token stops this phone getting the account's notifications.
  await apiClient.post("/api/auth/logout", {
    refreshToken,
    ...(pushToken ? { pushToken } : {}),
  });
};
