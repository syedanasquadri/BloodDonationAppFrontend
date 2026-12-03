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

export function formatBroadcastWaveStatus(
  broadcast: EmergencyBroadcastRecord,
  nowMs: number,
): string {
  const donorWord = broadcast.notifiedCount === 1 ? "donor" : "donors";

  switch (broadcast.status) {
    case "PENDING": {
      const countdown = formatRemainingCountdown(broadcast.nextWaveAt, nowMs);
      const base = `Wave ${broadcast.currentWave}: Notified ${broadcast.notifiedCount} nearest ${donorWord}`;
      return countdown
        ? `${base} — expanding radius in ${countdown}`
        : `${base} — expanding radius...`;
    }
    case "ACCEPTED":
      return `Wave ${broadcast.currentWave}: Accepted by ${
        broadcast.acceptedDonor?.name ?? "a compatible donor"
      } (${broadcast.notifiedCount} ${donorWord} notified)`;
    case "CANCELLED":
      return `Wave ${broadcast.currentWave}: Cancelled after notifying ${broadcast.notifiedCount} ${donorWord}`;
    case "EXHAUSTED":
      return `Wave ${broadcast.currentWave}: Notified all ${broadcast.notifiedCount} nearby compatible ${donorWord}`;
  }
}
