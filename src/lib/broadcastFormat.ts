import type { EmergencyBroadcastRecord } from "@/api/donationRequests";

export function formatRemainingCountdown(
  nextWaveAt: string | null,
  nowMs: number,
): string | null {
  if (!nextWaveAt) return null;
  const targetMs = new Date(nextWaveAt).getTime();
  if (Number.isNaN(targetMs)) return null;

  const remainingSeconds = Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;

  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function formatBroadcastStatus(
  broadcast: EmergencyBroadcastRecord,
  nowMs: number,
): string {
  switch (broadcast.status) {
    case "PENDING": {
      const countdown = formatRemainingCountdown(broadcast.nextWaveAt, nowMs);
      return countdown && countdown !== "00:00"
        ? `Alerting more donors in ${countdown}`
        : "Alerting more donors...";
    }
    case "ACCEPTED": {
      const acceptedCount = broadcast.acceptedDonors?.length ?? 1;
      const acceptedBy =
        acceptedCount > 1
          ? `${acceptedCount} donors`
          : (broadcast.acceptedDonor?.name ?? "a compatible donor");
      return `Accepted by ${acceptedBy}`;
    }
    case "CANCELLED":
      return "You cancelled this request";
    case "EXHAUSTED":
      return "All nearby donors have been alerted. They can still accept.";
    case "EXPIRED":
      return "Closed after 2 days without a donor.";
  }
}
