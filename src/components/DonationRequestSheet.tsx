import { useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  BLOOD_GROUPS,
  getBloodGroupLabel,
  type BloodGroup,
} from "@/constants/bloodGroups";
import { ButtonLoader } from "@/components/BloodLoader";
import type { DonorSearchResult } from "@/types/donorTypes";
import {
  setPendingDonationRequestDetails,
  type UrgencyLevel,
} from "@/api/donationRequests";
import HospitalAutocomplete from "@/components/HospitalAutocomplete";
import { getCurrentLocationWithAddress } from "@/lib/location";

type Props = {
  donor?: DonorSearchResult | null;
  broadcastBloodGroup?: BloodGroup | null;
  allowBloodGroupSelection?: boolean;
  visible: boolean;
  sending: boolean;
  error: string | null;
  userCoords?: { lat: number; lon: number } | null;
  onClose: () => void;
  onConfirm: (details?: {
    bloodGroup?: BloodGroup;
    hospitalName?: string;
    hospitalCity?: string;
    urgency?: UrgencyLevel;
  }) => void;
};

const URGENCY_OPTIONS: Array<{
  label: string;
  value: UrgencyLevel;
  activeBg: string;
  activeText: string;
  activeBorder: string;
}> = [
  {
    label: "Critical",
    value: "CRITICAL",
    activeBg: "bg-red-50",
    activeText: "text-red-700",
    activeBorder: "border-red-500",
  },
  {
    label: "Within 24h",
    value: "WITHIN_24H",
    activeBg: "bg-amber-50",
    activeText: "text-amber-700",
    activeBorder: "border-amber-500",
  },
  {
    label: "Scheduled",
    value: "SCHEDULED",
    activeBg: "bg-blue-50",
    activeText: "text-blue-700",
    activeBorder: "border-blue-500",
  },
];

export default function DonationRequestSheet({
  donor = null,
  broadcastBloodGroup = null,
  allowBloodGroupSelection = false,
  visible,
  sending,
  error,
  userCoords,
  onClose,
  onConfirm,
}: Props) {
  const isBroadcastMode = Boolean(
    broadcastBloodGroup || allowBloodGroupSelection,
  );
  const insets = useSafeAreaInsets();
  const [selectedBloodGroup, setSelectedBloodGroup] = useState<BloodGroup>(
    broadcastBloodGroup ?? "A_POSITIVE",
  );
  const [urgency, setUrgency] = useState<UrgencyLevel>(
    isBroadcastMode ? "CRITICAL" : "WITHIN_24H",
  );
  const [hospitalName, setHospitalName] = useState("");
  const [hospitalCity, setHospitalCity] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [cityTouched, setCityTouched] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [fallbackCoords, setFallbackCoords] = useState<{
    lat: number;
    lon: number;
  } | null>(null);
  const locationRequestedRef = useRef(false);
  const scrollRef = useRef<ScrollView>(null);
  const hospitalFieldY = useRef(0);

  // Once the keyboard has opened, bring the hospital fields to the top of the form.
  const scrollToHospitalField = () => {
    setTimeout(() => {
      scrollRef.current?.scrollTo({
        y: Math.max(0, hospitalFieldY.current - 12),
        animated: true,
      });
    }, 300);
  };

  useEffect(() => {
    if (!visible || userCoords !== undefined || locationRequestedRef.current) {
      return;
    }

    locationRequestedRef.current = true;
    let active = true;

    getCurrentLocationWithAddress()
      .then((loc) => {
        if (!active) return;
        setFallbackCoords(
          loc ? { lat: loc.latitude, lon: loc.longitude } : null,
        );
      })
      .catch(() => {
        if (active) setFallbackCoords(null);
      });

    return () => {
      active = false;
    };
  }, [visible, userCoords]);

  const effectiveCoords =
    userCoords !== undefined ? userCoords : fallbackCoords;

  useEffect(() => {
    if (visible) {
      if (broadcastBloodGroup) {
        setSelectedBloodGroup(broadcastBloodGroup);
      }
      setUrgency(isBroadcastMode ? "CRITICAL" : "WITHIN_24H");
    } else {
      setUrgency("WITHIN_24H");
      setHospitalName("");
      setHospitalCity("");
      setNameTouched(false);
      setCityTouched(false);
      setSubmitAttempted(false);
      setPendingDonationRequestDetails(null);
    }
  }, [visible, broadcastBloodGroup, isBroadcastMode]);

  const location = [donor?.city, donor?.state]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
    .join(", ");
  const distanceText =
    donor?.distanceKm !== undefined && donor?.distanceKm !== null
      ? donor.distanceKm === 0 || donor.distanceKm < 0.1
        ? "< 1 km away"
        : `${donor.distanceKm} km away`
      : null;
  const locationDetails = [location, distanceText].filter(Boolean).join(" · ");

  const trimmedHospital = hospitalName.trim();
  const trimmedCity = hospitalCity.trim();
  const isFormValid = trimmedHospital.length > 0 && trimmedCity.length > 0;
  const nameErrorMessage =
    (nameTouched || submitAttempted) && trimmedHospital.length === 0
      ? "Hospital name is required"
      : null;
  const cityErrorMessage =
    (cityTouched || submitAttempted) && trimmedCity.length === 0
      ? "Area / City is required"
      : null;

  const dismiss = () => {
    if (!sending) {
      setPendingDonationRequestDetails(null);
      setUrgency("WITHIN_24H");
      setHospitalName("");
      setHospitalCity("");
      setNameTouched(false);
      setCityTouched(false);
      setSubmitAttempted(false);
      onClose();
    }
  };

  const handleConfirm = () => {
    if (sending || (!donor && !isBroadcastMode)) return;

    if (!isFormValid) {
      setSubmitAttempted(true);
      return;
    }

    setPendingDonationRequestDetails({
      hospitalName: trimmedHospital,
      hospitalCity: trimmedCity,
      urgency,
    });

    onConfirm({
      ...(isBroadcastMode && { bloodGroup: selectedBloodGroup }),
      hospitalName: trimmedHospital,
      hospitalCity: trimmedCity,
      urgency,
    });
  };

  return (
    <Modal
      visible={visible && (donor !== null || isBroadcastMode)}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={dismiss}
    >
      {/* "padding" on Android too: inside a Modal the window is not resized,
          so the sheet has to be lifted above the keyboard itself. */}
      <KeyboardAvoidingView className="flex-1 justify-end" behavior="padding">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close donation request confirmation"
          className="absolute inset-0 bg-black/45"
          onPress={dismiss}
          disabled={sending}
        />
        <View
          className="max-h-[90%] rounded-t-[28px] border-t border-border bg-background px-5 pt-3"
          style={{ paddingBottom: Math.max(insets.bottom, 20) + 16 }}
        >
          <View className="mb-4 flex-row items-center justify-between">
            <View className="h-1.5 w-10 rounded-full bg-border" />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              className="h-10 w-10 items-center justify-center rounded-full bg-white border border-border"
              onPress={dismiss}
              disabled={sending}
            >
              <Text className="text-xl text-muted">×</Text>
            </Pressable>
          </View>

          <ScrollView
            ref={scrollRef}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <Text className="text-2xl font-bold text-text">
              {isBroadcastMode ? "Emergency request" : "Send a request?"}
            </Text>
            <Text className="mb-4 mt-1 text-sm leading-5 text-muted">
              {isBroadcastMode
                ? "We alert the 10 nearest matching donors at once. If nobody accepts, we alert 10 more every 5 minutes."
                : "Your donation request will be sent directly to this donor."}
            </Text>

            {isBroadcastMode && allowBloodGroupSelection && (
              <View className="mb-4">
                <Text className="mb-2 text-sm font-semibold text-text">
                  Needed Blood Group
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {BLOOD_GROUPS.map((group) => {
                    const active = selectedBloodGroup === group.value;
                    return (
                      <Pressable
                        key={group.value}
                        accessibilityRole="button"
                        accessibilityLabel={`Select blood group ${group.label}`}
                        onPress={() => setSelectedBloodGroup(group.value)}
                        disabled={sending}
                        className={`rounded-xl border px-3.5 py-2 ${
                          active
                            ? "border-primary bg-red-50"
                            : "border-border bg-white"
                        }`}
                      >
                        <Text
                          className={`text-sm font-bold ${
                            active ? "text-primary" : "text-text"
                          }`}
                        >
                          {group.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            {isBroadcastMode &&
              !allowBloodGroupSelection &&
              broadcastBloodGroup && (
                <View className="mb-4 flex-row items-center justify-between rounded-2xl border border-red-200 bg-red-50/70 p-4">
                  <View className="mr-3 flex-1">
                    <Text className="text-xs font-semibold uppercase tracking-wide text-red-700">
                      Alerting first
                    </Text>
                    <Text className="mt-1 text-base font-bold text-text">
                      10 nearest matching donors
                    </Text>
                  </View>
                  <View className="rounded-full bg-white px-4 py-2 border border-red-200">
                    <Text className="font-bold text-primary">
                      {getBloodGroupLabel(selectedBloodGroup)}
                    </Text>
                  </View>
                </View>
              )}

            {donor && (
              <View className="mb-4 rounded-2xl border border-border bg-white p-4">
                <View className="flex-row items-center justify-between">
                  <View className="mr-3 flex-1">
                    <Text className="text-xs font-medium uppercase tracking-wide text-muted">
                      Selected donor
                    </Text>
                    <Text className="mt-1 text-lg font-bold text-text">
                      {donor.name}
                    </Text>
                    {locationDetails ? (
                      <Text className="mt-1 text-sm text-muted">
                        {locationDetails}
                      </Text>
                    ) : null}
                  </View>
                  <View className="rounded-full bg-red-50 px-4 py-2">
                    <Text className="font-bold text-primary">
                      {getBloodGroupLabel(donor.bloodGroup)}
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {/* Urgency Selector Pills */}
            <Text className="mb-2 text-sm font-semibold text-text">
              Urgency Level
            </Text>
            <View className="mb-4 flex-row gap-2">
              {URGENCY_OPTIONS.map((option) => {
                const isSelected = urgency === option.value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="button"
                    accessibilityLabel={`Select urgency ${option.label}`}
                    onPress={() => setUrgency(option.value)}
                    disabled={sending}
                    className={`flex-1 items-center justify-center rounded-xl border py-2.5 px-1 ${
                      isSelected
                        ? `${option.activeBg} ${option.activeBorder}`
                        : "border-border bg-white"
                    }`}
                  >
                    <Text
                      className={`text-xs font-bold ${
                        isSelected ? option.activeText : "text-muted"
                      }`}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View
              onLayout={(event) => {
                hospitalFieldY.current = event.nativeEvent.layout.y;
              }}
            >
              <HospitalAutocomplete
                onFieldFocus={scrollToHospitalField}
                coords={effectiveCoords}
                name={hospitalName}
                city={hospitalCity}
                onChange={({ name, city }) => {
                  if (name !== hospitalName) {
                    setNameTouched(true);
                  }
                  if (city !== hospitalCity) {
                    setCityTouched(true);
                  }
                  setHospitalName(name);
                  setHospitalCity(city);
                }}
                nameError={nameErrorMessage}
                cityError={cityErrorMessage}
                onBlurName={() => setNameTouched(true)}
                onBlurCity={() => setCityTouched(true)}
                editable={!sending}
              />
            </View>

            {error ? (
              <View className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3">
                <Text className="text-sm leading-5 text-error">{error}</Text>
              </View>
            ) : null}

            <Pressable
              accessibilityRole="button"
              className={`mb-3 h-[52px] flex-row items-center justify-center rounded-xl ${
                sending
                  ? "bg-muted"
                  : !isFormValid
                    ? "bg-primary opacity-50"
                    : "bg-primary"
              }`}
              onPress={handleConfirm}
              disabled={sending || (!donor && !isBroadcastMode) || !isFormValid}
            >
              {sending ? <ButtonLoader /> : null}
              <Text className={`font-bold text-white ${sending ? "ml-2" : ""}`}>
                {sending
                  ? isBroadcastMode
                    ? "Sending Request..."
                    : "Sending Request..."
                  : isBroadcastMode
                    ? "Alert 10 nearest donors"
                    : "Confirm & Send Request"}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              className="h-12 items-center justify-center rounded-xl"
              onPress={dismiss}
              disabled={sending}
            >
              <Text
                className={`font-semibold ${sending ? "text-muted" : "text-text"}`}
              >
                Cancel
              </Text>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
