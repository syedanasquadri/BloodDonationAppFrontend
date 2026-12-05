import { apiClient } from "@/api/client";
import type { BloodGroup } from "@/constants/bloodGroups";

export type DonationRequestStatus =
  | "PENDING"
  | "ACCEPTED"
  | "REJECTED"
  | "CANCELLED"
  | "EXPIRED";

export type UrgencyLevel = "CRITICAL" | "WITHIN_24H" | "SCHEDULED";

export type BroadcastStatus =
  | "PENDING"
  | "ACCEPTED"
  | "CANCELLED"
  | "EXHAUSTED"
  | "EXPIRED";

/** The requester's answer to "Did you get blood?". */
export type RequestOutcome = "GOT_BLOOD" | "STILL_NEEDED" | "NOT_NEEDED";

export type ReportReason = "FAKE_REQUEST" | "ABUSIVE" | "ASKED_FOR_MONEY" | "OTHER";

export type CounterpartyUser = {
  id: number;
  name: string;
  bloodGroup: BloodGroup;
  city: string | null;
  state: string | null;
  phone?: string | null;
};

export type ReceivedDonationRequest = {
  id: number;
  requesterId: number;
  donorId: number;
  bloodGroup: BloodGroup;
  status: DonationRequestStatus;
  hospitalName?: string | null;
  hospitalCity?: string | null;
  urgency?: UrgencyLevel;
  /** Set when the donor confirmed they gave blood. */
  donatedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  requester?: CounterpartyUser | null;
};

export type SentDonationRequest = {
  id: number;
  requesterId: number;
  donorId: number;
  bloodGroup: BloodGroup;
  status: DonationRequestStatus;
  hospitalName?: string | null;
  hospitalCity?: string | null;
  urgency?: UrgencyLevel;
  outcome?: RequestOutcome | null;
  createdAt: string;
  updatedAt: string;
  donor?: CounterpartyUser | null;
};

export type DonationRequestRecord = SentDonationRequest;

export type DonationRequestDecision = "ACCEPTED" | "REJECTED";

export type CreateDonationRequestInput = {
  donorId: number;
  bloodGroup: string;
  hospitalName?: string | null;
  hospitalCity?: string | null;
  urgency?: UrgencyLevel;
};

export type EmergencyBroadcastRecord = {
  id: number;
  requesterId: number;
  bloodGroup: BloodGroup;
  hospitalName?: string | null;
  hospitalCity?: string | null;
  urgency: UrgencyLevel;
  latitude?: number | null;
  longitude?: number | null;
  status: BroadcastStatus;
  currentWave: number;
  notifiedDonorIds: number[];
  notifiedCount: number;
  lastWaveNotifiedCount?: number;
  /** Distance to the farthest alerted donor. Missing when locations are unknown. */
  radiusKm?: number | null;
  nextWaveAt: string | null;
  acceptedDonorId?: number | null;
  acceptedDonor?: CounterpartyUser | null;
  /** Every donor who accepted, first to accept first. */
  acceptedDonors?: CounterpartyUser[];
  /** Requests still waiting for an answer after a donor accepted. */
  pendingCount?: number;
  outcome?: RequestOutcome | null;
  createdAt: string;
  updatedAt: string;
};

export type TriggerBroadcastInput = {
  bloodGroup: BloodGroup;
  lat?: number;
  lng?: number;
  hospitalName?: string | null;
  hospitalCity?: string | null;
  urgency?: UrgencyLevel;
};

let pendingSheetDetails: {
  hospitalName?: string;
  hospitalCity?: string;
  urgency?: UrgencyLevel;
} | null = null;

export const setPendingDonationRequestDetails = (
  details: {
    hospitalName?: string;
    hospitalCity?: string;
    urgency?: UrgencyLevel;
  } | null,
) => {
  pendingSheetDetails = details;
};

export const createDonationRequest = async (
  request: CreateDonationRequestInput
) => {
  const mergedPayload: CreateDonationRequestInput = {
    ...request,
    hospitalName: request.hospitalName ?? pendingSheetDetails?.hospitalName,
    hospitalCity: request.hospitalCity ?? pendingSheetDetails?.hospitalCity,
    urgency: request.urgency ?? pendingSheetDetails?.urgency ?? "WITHIN_24H",
  };
  pendingSheetDetails = null;

  const response = await apiClient.post(
    "/api/donation-requests",
    mergedPayload
  );

  return response.data;
};

export const getReceivedDonationRequests = async (
  signal?: AbortSignal,
): Promise<ReceivedDonationRequest[]> => {
  const response = await apiClient.get<ReceivedDonationRequest[]>(
    "/api/donation-requests/received",
    { signal },
  );

  return response.data;
};

export const getSentDonationRequests = async (
  signal?: AbortSignal,
): Promise<DonationRequestRecord[]> => {
  const response = await apiClient.get<DonationRequestRecord[]>(
    "/api/donation-requests/sent",
    { signal },
  );

  return response.data;
};

export const updateDonationRequestStatus = async (
  id: number,
  status: DonationRequestDecision,
): Promise<ReceivedDonationRequest> => {
  const response = await apiClient.patch<ReceivedDonationRequest>(
    `/api/donation-requests/${id}/status`,
    { status },
  );

  return response.data;
};

export const triggerEmergencyBroadcast = async (
  input: TriggerBroadcastInput,
): Promise<EmergencyBroadcastRecord> => {
  const response = await apiClient.post<EmergencyBroadcastRecord>(
    "/api/donation-requests/broadcast",
    input,
  );

  return response.data;
};

export const getMyBroadcasts = async (
  signal?: AbortSignal,
): Promise<EmergencyBroadcastRecord[]> => {
  const response = await apiClient.get<EmergencyBroadcastRecord[]>(
    "/api/donation-requests/broadcasts",
    { signal },
  );

  return response.data;
};

export const cancelEmergencyBroadcast = async (
  id: number,
): Promise<EmergencyBroadcastRecord> => {
  const response = await apiClient.patch<EmergencyBroadcastRecord>(
    `/api/donation-requests/broadcast/${id}/cancel`,
  );

  return response.data;
};

export const closeEmergencyBroadcast = async (
  id: number,
): Promise<EmergencyBroadcastRecord> => {
  const response = await apiClient.patch<EmergencyBroadcastRecord>(
    `/api/donation-requests/broadcast/${id}/close`,
  );

  return response.data;
};

export const setBroadcastOutcome = async (
  id: number,
  outcome: RequestOutcome,
): Promise<EmergencyBroadcastRecord> => {
  const response = await apiClient.patch<EmergencyBroadcastRecord>(
    `/api/donation-requests/broadcast/${id}/outcome`,
    { outcome },
  );

  return response.data;
};

export const setRequestOutcome = async (
  id: number,
  outcome: RequestOutcome,
): Promise<void> => {
  await apiClient.patch(`/api/donation-requests/${id}/outcome`, { outcome });
};

/** Reports the other person on a request. They can no longer send requests to the reporter. */
export const reportRequest = async (
  requestId: number,
  reason: ReportReason,
): Promise<{ message: string }> => {
  const response = await apiClient.post<{ message: string }>("/api/reports", {
    requestId,
    reason,
  });

  return response.data;
};

/** Donor confirms they gave blood for a request they accepted. */
export const markDonated = async (
  requestId: number,
): Promise<{ id: number; donatedAt: string }> => {
  const response = await apiClient.patch<{ id: number; donatedAt: string }>(
    `/api/donation-requests/${requestId}/donated`,
  );

  return response.data;
};
