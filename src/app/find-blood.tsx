import { Alert, Linking, Pressable, ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { useState } from "react";
import BloodGroupButton from "../components/BloodGroupButton";
import BloodLoader from "../components/BloodLoader";
import Button from "../components/Button";
import { BLOOD_GROUPS } from "@/constants/bloodGroups";
import { useSearchLocation } from "@/hooks/use-search-location";

export default function FindBlood() {
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const { location, locating, refresh } = useSearchLocation();

  const handleFindDonors = () => {
    if (!selectedGroup || locating) return;

    router.push({
      pathname: "/donors",
      params: {
        bloodGroup: selectedGroup,
        locationSource: location.source,
        ...(location.latitude !== null && location.longitude !== null
          ? {
              lat: String(location.latitude),
              lng: String(location.longitude),
              place: location.label ?? "",
            }
          : {}),
      },
    });
  };

  const handleUpdateLocation = async () => {
    if (await refresh()) return;

    Alert.alert(
      "Couldn't get your location",
      "Check that location is turned on and that DUA is allowed to use it.",
      [
        { text: "Not now", style: "cancel" },
        { text: "Open settings", onPress: () => void Linking.openSettings() },
      ],
    );
  };

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="px-5 pb-10 pt-16"
    >
      <Text className="text-3xl font-bold text-text">Find Blood</Text>

      <Text className="mb-6 mt-2 text-base text-muted">
        Select the blood group you need
      </Text>

      <View className="mb-6 flex-row flex-wrap justify-between gap-4">
        {BLOOD_GROUPS.map((group) => (
          <BloodGroupButton
            key={group.value}
            group={group.label}
            selected={selectedGroup === group.value}
            onPress={() => setSelectedGroup(group.value)}
          />
        ))}
      </View>

      <View className="mb-6 rounded-2xl border border-border bg-[#FAF8F5] p-4">
        {locating ? (
          <View className="flex-row items-center">
            <BloodLoader size={26} />
            <Text className="ml-3 flex-1 text-sm text-muted">
              Getting your location...
            </Text>
          </View>
        ) : (
          <>
            <Text className="text-xs font-bold uppercase tracking-wider text-muted">
              {location.source === "gps"
                ? "📍 Searching near"
                : location.source === "profile"
                  ? "📍 Using your profile location"
                  : "📍 Location is off"}
            </Text>
            <Text
              className="mt-1 text-base font-semibold leading-6 text-text"
              numberOfLines={3}
            >
              {location.label ??
                "Turn on location to see the nearest donors first."}
            </Text>
            <Pressable
              accessibilityRole="button"
              className="mt-3 h-11 items-center justify-center rounded-xl border border-red-200 bg-white active:opacity-80"
              onPress={() => void handleUpdateLocation()}
            >
              <Text className="font-bold text-primary">
                {location.source === "gps"
                  ? "Update location"
                  : "Use my current location"}
              </Text>
            </Pressable>
          </>
        )}
      </View>

      <Button
        title="Find Donors"
        onPress={handleFindDonors}
        disabled={!selectedGroup || locating}
      />
    </ScrollView>
  );
}
