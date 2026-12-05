import { useEffect, useRef, useState } from "react";
import {
  Alert,
  ScrollView,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import BloodLoader, { ButtonLoader } from "@/components/BloodLoader";
import { updateMyProfile } from "@/api/users";
import { BLOOD_GROUPS, type BloodGroup } from "@/constants/bloodGroups";
import { useAuth } from "@/context/AuthContext";
import { getCurrentLocationWithAddress } from "@/lib/location";

export default function CompleteProfileScreen() {
  const router = useRouter();
  const { user, setAuthUser, logout } = useAuth();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [bloodGroup, setBloodGroup] = useState<BloodGroup | "">("");
  const [isAvailable, setIsAvailable] = useState(true);
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [latitude, setLatitude] = useState<number | undefined>();
  const [longitude, setLongitude] = useState<number | undefined>();
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationStatus, setLocationStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const initializedFromUserRef = useRef(false);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!user || initializedFromUserRef.current) return;

    initializedFromUserRef.current = true;
    if (user.name) setName(user.name);
    if (user.phone) setPhone(user.phone.replace(/^\+91/, ""));
    if (user.bloodGroup) setBloodGroup(user.bloodGroup);
    if (typeof user.isAvailable === "boolean") setIsAvailable(user.isAvailable);
    if (user.address) setAddress(user.address);
    if (user.city) setCity(user.city);
    if (user.state) setState(user.state);
    if (user.latitude !== null) setLatitude(user.latitude);
    if (user.longitude !== null) setLongitude(user.longitude);
  }, [user]);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) {
        clearTimeout(statusTimerRef.current);
      }
    };
  }, []);

  const setTimedLocationStatus = (message: string, durationMs = 3500) => {
    if (statusTimerRef.current) {
      clearTimeout(statusTimerRef.current);
    }
    setLocationStatus(message);
    statusTimerRef.current = setTimeout(() => {
      setLocationStatus(null);
    }, durationMs);
  };

  const handleUseCurrentLocation = async () => {
    try {
      setLocationLoading(true);
      setLocationStatus(null);
      if (statusTimerRef.current) {
        clearTimeout(statusTimerRef.current);
      }
      const loc = await getCurrentLocationWithAddress();
      if (!loc) {
        setTimedLocationStatus(
          "Location permission denied or unavailable.",
          4000,
        );
        return;
      }
      setLatitude(loc.latitude);
      setLongitude(loc.longitude);
      if (loc.address) setAddress(loc.address);
      if (loc.city) setCity(loc.city);
      if (loc.state) setState(loc.state);
      setTimedLocationStatus("Location captured successfully.");
    } catch {
      setTimedLocationStatus("Unable to determine location.", 4000);
    } finally {
      setLocationLoading(false);
    }
  };

  const handleSubmit = async (skipLocation = false) => {
    const trimmedName = name.trim();
    const cleanedPhone = phone.trim();

    if (!trimmedName) {
      setError("Please enter your full name.");
      return;
    }

    if (!/^[6-9]\d{9}$/.test(cleanedPhone)) {
      setError("Enter a valid 10-digit Indian mobile number.");
      return;
    }

    if (!bloodGroup) {
      setError("Please select your blood group.");
      return;
    }

    // Emergency requests only reach donors whose location is known.
    if (latitude === undefined && !skipLocation) {
      Alert.alert(
        "Add your location?",
        "Patients near you can only find you if we know roughly where you are. Without it, you won't get emergency requests.",
        [
          { text: "Skip for now", style: "cancel", onPress: () => void handleSubmit(true) },
          { text: "Add location", onPress: () => void handleUseCurrentLocation() },
        ],
      );
      return;
    }

    try {
      setLoading(true);
      setError("");

      const updatedProfile = await updateMyProfile({
        name: trimmedName,
        phone: cleanedPhone,
        bloodGroup,
        isAvailable,
        address: address.trim() || null,
        city: city.trim() || null,
        state: state.trim() || null,
        latitude: latitude ?? null,
        longitude: longitude ?? null,
      });

      setAuthUser({
        ...updatedProfile,
        needsOnboarding: false,
      });
      router.replace("/home");
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          "Unable to save your profile. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    router.replace("/(auth)/login");
  };

  return (
    <ScrollView
      className="flex-1 bg-[#FAF8F5]"
      contentContainerStyle={{ flexGrow: 1, padding: 24, paddingTop: 64 }}
      keyboardShouldPersistTaps="handled"
    >
      <Text className="text-3xl font-bold text-[#B42335]">DUA</Text>

      <Text className="mt-8 text-3xl font-bold text-gray-900">
        Complete your profile
      </Text>

      <Text className="mt-2 text-base text-gray-500">
        Add your mobile number and blood group so donors and requesters can
        reach you directly.
      </Text>

      <Text className="mb-2 mt-8 font-semibold text-gray-800">Full Name *</Text>

      <TextInput
        className="rounded-xl border border-gray-300 bg-white px-4 py-4 text-gray-900"
        placeholder="Enter your full name"
        value={name}
        onChangeText={(value) => {
          setName(value);
          setError("");
        }}
        editable={!loading}
      />

      <Text className="mb-2 mt-6 font-semibold text-gray-800">
        Mobile Number *
      </Text>

      <View className="flex-row items-center rounded-xl border border-gray-300 bg-white px-4">
        <Text className="mr-3 text-base font-semibold text-gray-800">+91</Text>
        <TextInput
          className="flex-1 py-4 text-base text-gray-900"
          placeholder="Enter 10-digit mobile number"
          keyboardType="phone-pad"
          maxLength={10}
          value={phone}
          onChangeText={(value) => {
            setPhone(value.replace(/\D/g, ""));
            setError("");
          }}
          editable={!loading}
        />
      </View>

      <Text className="mb-3 mt-6 font-semibold text-gray-800">
        Blood Group *
      </Text>

      <View className="flex-row flex-wrap gap-3">
        {BLOOD_GROUPS.map((group) => (
          <TouchableOpacity
            key={group.value}
            onPress={() => {
              setBloodGroup(group.value);
              setError("");
            }}
            disabled={loading}
            className={`w-[21%] items-center rounded-xl border py-4 ${
              bloodGroup === group.value
                ? "border-[#B42335] bg-[#B42335]"
                : "border-gray-300 bg-white"
            }`}
          >
            <Text
              className={`font-bold ${
                bloodGroup === group.value ? "text-white" : "text-gray-800"
              }`}
            >
              {group.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View className="mt-6 flex-row items-center justify-between rounded-xl border border-gray-300 bg-white px-4 py-3.5">
        <View className="flex-1 pr-4">
          <Text className="font-semibold text-gray-800">
            Available to Donate
          </Text>
          <Text className="mt-0.5 text-xs text-gray-500">
            Show my profile to nearby patients looking for blood
          </Text>
        </View>
        <Switch
          value={isAvailable}
          onValueChange={setIsAvailable}
          disabled={loading}
          trackColor={{ false: "#D1D5DB", true: "#B42335" }}
          thumbColor="#FFFFFF"
        />
      </View>

      <View className="mb-2 mt-6 flex-row items-center justify-between">
        <Text className="font-semibold text-gray-800">City (Optional)</Text>
        <TouchableOpacity
          onPress={handleUseCurrentLocation}
          disabled={locationLoading || loading}
          className="flex-row items-center rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 active:opacity-70"
        >
          {locationLoading ? (
            <BloodLoader size={20} />
          ) : (
            <Text className="text-xs font-bold text-[#B42335]">
              📍 Use Current Location
            </Text>
          )}
        </TouchableOpacity>
      </View>
      {locationStatus ? (
        <Text
          className={`mb-2 text-xs ${
            latitude !== undefined ? "text-green-700" : "text-gray-500"
          }`}
        >
          {locationStatus}
        </Text>
      ) : null}

      <TextInput
        className="rounded-xl border border-gray-300 bg-white px-4 py-4 text-gray-900"
        placeholder="Enter your city"
        value={city}
        onChangeText={setCity}
        editable={!loading}
      />

      <Text className="mb-2 mt-5 font-semibold text-gray-800">
        Address (Optional)
      </Text>

      <TextInput
        className="rounded-xl border border-gray-300 bg-white px-4 py-4 text-gray-900"
        placeholder="Enter your address"
        value={address}
        onChangeText={setAddress}
        editable={!loading}
      />

      <Text className="mb-2 mt-5 font-semibold text-gray-800">
        State (Optional)
      </Text>

      <TextInput
        className="rounded-xl border border-gray-300 bg-white px-4 py-4 text-gray-900"
        placeholder="Enter your state"
        value={state}
        onChangeText={setState}
        editable={!loading}
      />

      {error ? (
        <Text className="mt-4 text-sm text-red-600">{error}</Text>
      ) : null}

      <TouchableOpacity
        onPress={() => void handleSubmit()}
        disabled={loading}
        className={`mt-8 items-center rounded-xl bg-[#B42335] py-4 ${
          loading ? "opacity-70" : ""
        }`}
      >
        {loading ? (
          <ButtonLoader />
        ) : (
          <Text className="font-bold text-white">Save & Continue</Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity
        onPress={() => void handleSignOut()}
        disabled={loading}
        className="mt-4 items-center py-2"
      >
        <Text className="text-sm font-semibold text-gray-500">
          Use a different Google account
        </Text>
      </TouchableOpacity>
    </ScrollView>
  );
}
