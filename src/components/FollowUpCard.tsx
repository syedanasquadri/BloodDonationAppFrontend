import { isAxiosError } from "axios";
import { useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import type { RequestOutcome } from "@/api/donationRequests";

const ANSWERS: { value: RequestOutcome; label: string }[] = [
  { value: "GOT_BLOOD", label: "Yes, got blood" },
  { value: "STILL_NEEDED", label: "Still need it" },
  { value: "NOT_NEEDED", label: "Didn't need it" },
];

const ANSWER_TEXT: Record<RequestOutcome, string> = {
  GOT_BLOOD: "You got blood. We're glad we could help. 🙏",
  STILL_NEEDED: "You still need blood. Donors who were alerted can still accept.",
  NOT_NEEDED: "You told us you didn't need blood.",
};

type FollowUpCardProps = {
  outcome?: RequestOutcome | null;
  /** Mentioned under the question when answering also ends the search. */
  stopsSearch?: boolean;
  onAnswer: (outcome: RequestOutcome) => Promise<unknown>;
};

/** Asks the requester whether they got blood, then shows their answer. */
export default function FollowUpCard({ outcome, stopsSearch, onAnswer }: FollowUpCardProps) {
  const [sending, setSending] = useState<RequestOutcome | null>(null);

  if (outcome) {
    return (
      <View className="mt-4 rounded-xl bg-[#FAF8F5] p-3">
        <Text className="text-sm text-muted">{ANSWER_TEXT[outcome]}</Text>
      </View>
    );
  }

  const answer = async (value: RequestOutcome) => {
    if (sending) return;
    setSending(value);
    try {
      await onAnswer(value);
    } catch (err) {
      const message = isAxiosError(err) ? err.response?.data?.message : null;
      Alert.alert(
        "Couldn't save your answer",
        typeof message === "string" ? message : "Check your connection and try again.",
      );
    } finally {
      setSending(null);
    }
  };

  return (
    <View className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-3.5">
      <Text className="text-base font-bold text-text">Did you get the blood you needed?</Text>
      {stopsSearch ? (
        <Text className="mt-1 text-xs leading-4 text-muted">
          If you don&apos;t need it any more, we&apos;ll stop alerting donors.
        </Text>
      ) : null}
      <View className="mt-3 gap-2">
        {ANSWERS.map((item) => (
          <Pressable
            key={item.value}
            accessibilityRole="button"
            onPress={() => void answer(item.value)}
            disabled={sending !== null}
            className={`h-11 items-center justify-center rounded-xl border active:opacity-80 ${
              item.value === "GOT_BLOOD"
                ? "border-green-700 bg-green-700"
                : "border-border bg-white"
            } ${sending && sending !== item.value ? "opacity-50" : ""}`}
          >
            <Text
              className={`font-bold ${item.value === "GOT_BLOOD" ? "text-white" : "text-text"}`}
            >
              {sending === item.value ? "Saving..." : item.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
