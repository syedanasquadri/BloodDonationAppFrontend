import { isAxiosError } from "axios";
import { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { reportRequest, type ReportReason } from "@/api/donationRequests";
import { ButtonLoader } from "@/components/BloodLoader";

const REASONS: { value: ReportReason; label: string }[] = [
  { value: "FAKE_REQUEST", label: "Fake request / not a real need" },
  { value: "ASKED_FOR_MONEY", label: "Asked for money" },
  { value: "ABUSIVE", label: "Rude or abusive" },
  { value: "OTHER", label: "Something else" },
];

type ReportSheetProps = {
  /** The request being reported, or null when the sheet is closed. */
  requestId: number | null;
  personName: string;
  onClose: () => void;
  onReported: (requestId: number, message: string) => void;
};

export default function ReportSheet({
  requestId,
  personName,
  onClose,
  onReported,
}: ReportSheetProps) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    if (sending) return;
    setReason(null);
    setError(null);
    onClose();
  };

  const send = async () => {
    if (requestId === null || !reason || sending) return;
    setSending(true);
    setError(null);
    try {
      const { message } = await reportRequest(requestId, reason);
      setReason(null);
      onReported(requestId, message);
    } catch (err) {
      const message = isAxiosError(err) ? err.response?.data?.message : null;
      setError(
        typeof message === "string"
          ? message
          : "We couldn't send the report. Check your connection and try again.",
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      visible={requestId !== null}
      transparent
      animationType="slide"
      onRequestClose={close}
    >
      <Pressable className="flex-1 justify-end bg-black/40" onPress={close}>
        <Pressable className="rounded-t-3xl bg-white px-5 pb-8 pt-6" onPress={() => {}}>
          <Text className="text-2xl font-bold text-text">Report a problem</Text>
          <Text className="mb-5 mt-1 text-sm leading-5 text-muted">
            {personName} will not be able to send you requests again. We review every
            report.
          </Text>

          {REASONS.map((item) => {
            const selected = reason === item.value;
            return (
              <Pressable
                key={item.value}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => setReason(item.value)}
                disabled={sending}
                className={`mb-2.5 flex-row items-center rounded-xl border px-4 py-3.5 ${
                  selected ? "border-primary bg-red-50" : "border-border bg-white"
                }`}
              >
                <View
                  className={`mr-3 h-5 w-5 items-center justify-center rounded-full border-2 ${
                    selected ? "border-primary" : "border-border"
                  }`}
                >
                  {selected ? <View className="h-2.5 w-2.5 rounded-full bg-primary" /> : null}
                </View>
                <Text className="flex-1 text-base text-text">{item.label}</Text>
              </Pressable>
            );
          })}

          {error ? <Text className="mb-2 mt-1 text-sm text-error">{error}</Text> : null}

          <Pressable
            accessibilityRole="button"
            onPress={() => void send()}
            disabled={!reason || sending}
            className={`mt-3 h-12 flex-row items-center justify-center rounded-xl bg-primary ${
              !reason ? "opacity-50" : ""
            }`}
          >
            {sending ? <ButtonLoader /> : null}
            <Text className={`font-bold text-white ${sending ? "ml-2" : ""}`}>
              {sending ? "Sending..." : "Send report"}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={close}
            disabled={sending}
            className="h-12 items-center justify-center"
          >
            <Text className="font-semibold text-text">Cancel</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
