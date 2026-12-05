import { Modal, Pressable, Text } from "react-native";

const DAY_MS = 24 * 60 * 60 * 1000;

// Rough answers are enough: they decide whether the donor is still resting.
const CHOICES: { label: string; daysAgo: number | null }[] = [
  { label: "Today", daysAgo: 0 },
  { label: "In the last month", daysAgo: 15 },
  { label: "1 to 3 months ago", daysAgo: 60 },
  { label: "More than 3 months ago", daysAgo: 120 },
  { label: "I have never given blood", daysAgo: null },
];

type LastDonationSheetProps = {
  visible: boolean;
  saving: boolean;
  onClose: () => void;
  /** ISO date of the donation, or null for "never". */
  onChoose: (lastDonatedAt: string | null) => void;
};

/** Asks when the donor last gave blood, with simple choices instead of a date picker. */
export default function LastDonationSheet({
  visible,
  saving,
  onClose,
  onChoose,
}: LastDonationSheetProps) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable className="flex-1 justify-end bg-black/40" onPress={saving ? undefined : onClose}>
        <Pressable className="rounded-t-3xl bg-white px-5 pb-8 pt-6" onPress={() => {}}>
          <Text className="text-2xl font-bold text-text">When did you last give blood?</Text>
          <Text className="mb-5 mt-1 text-sm leading-5 text-muted">
            After giving blood, your body needs about 3 months to recover. We won&apos;t
            send you requests during that time.
          </Text>

          {CHOICES.map((choice) => (
            <Pressable
              key={choice.label}
              accessibilityRole="button"
              disabled={saving}
              onPress={() =>
                onChoose(
                  choice.daysAgo === null
                    ? null
                    : new Date(Date.now() - choice.daysAgo * DAY_MS).toISOString(),
                )
              }
              className={`mb-2.5 rounded-xl border border-border bg-white px-4 py-3.5 active:bg-red-50 ${
                saving ? "opacity-50" : ""
              }`}
            >
              <Text className="text-base text-text">{choice.label}</Text>
            </Pressable>
          ))}

          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            disabled={saving}
            className="h-12 items-center justify-center"
          >
            <Text className="font-semibold text-text">{saving ? "Saving..." : "Cancel"}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
