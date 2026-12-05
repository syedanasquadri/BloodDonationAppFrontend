import { apiClient } from "@/api/client";
import type { BloodGroup } from "@/constants/bloodGroups";

export type UserProfile = {
  id: number;
  name: string | null;
  bloodGroup: BloodGroup | null;
  phone: string | null;
  email?: string | null;
  isAvailable: boolean;
  /** Paused after reports from other users; cannot send requests. */
  isSuspended?: boolean;
  /** When the donor last gave blood; they rest for 90 days after. */
  lastDonatedAt?: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  latitude: number | null;
  longitude: number | null;
  phoneVerified: boolean;
  isPhoneVerified?: boolean;
  needsOnboarding?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type UpdateUserProfileInput = {
  name?: string;
  bloodGroup?: BloodGroup;
  phone?: string;
  isAvailable?: boolean;
  lastDonatedAt?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

export const getMyProfile = async (
  signal?: AbortSignal,
): Promise<UserProfile> => {
  const response = await apiClient.get<UserProfile>("/api/users/me", {
    signal,
  });

  return response.data;
};

export const getCurrentUserProfile = getMyProfile;

export const updateMyProfile = async (
  input: UpdateUserProfileInput,
): Promise<UserProfile> => {
  const response = await apiClient.patch<UserProfile>("/api/users/me", input);

  return response.data;
};

export const updateUserProfile = async (
  userId: number,
  input: UpdateUserProfileInput,
): Promise<UserProfile> => {
  const response = await apiClient.put<UserProfile>(
    `/api/users/${userId}`,
    input,
  );

  return response.data;
};

/** Permanently deletes the signed-in user's account and their requests. */
export const deleteMyAccount = async (userId: number): Promise<void> => {
  await apiClient.delete(`/api/users/${userId}`);
};
