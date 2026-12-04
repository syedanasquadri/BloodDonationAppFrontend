import { useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, Text, TextInput, View } from "react-native";
import { useDebounce } from "@/hooks/use-debounce";
import { searchNearbyHospitals, type HospitalResult } from "@/lib/hospitals";

export interface HospitalAutocompleteProps {
  coords: { lat: number; lon: number } | null;
  name: string;
  city: string;
  onChange: (v: { name: string; city: string }) => void;
  nameError?: string | null;
  cityError?: string | null;
  onBlurName?: () => void;
  onBlurCity?: () => void;
  editable?: boolean;
}

export default function HospitalAutocomplete({
  coords,
  name,
  city,
  onChange,
  nameError,
  cityError,
  onBlurName,
  onBlurCity,
  editable = true,
}: HospitalAutocompleteProps) {
  const debouncedName = useDebounce(name, 400);

  const [results, setResults] = useState<HospitalResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [selected, setSelected] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    if (name.length === 0) {
      abortControllerRef.current?.abort();
      setResults([]);
      setSearching(false);
      setHasSearched(false);
      setSearchError(null);
      setDropdownOpen(false);
      setManualMode(false);
      setSelected(false);
    }
  }, [name]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const trimmed = debouncedName.trim();

    if (selected || manualMode || !coords || trimmed.length < 2) {
      abortControllerRef.current?.abort();
      setSearching(false);
      if (trimmed.length < 2) {
        setDropdownOpen(false);
        setResults([]);
        setHasSearched(false);
        setSearchError(null);
      }
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const reqId = ++requestSeqRef.current;

    setSearching(true);
    setHasSearched(false);
    setSearchError(null);
    setDropdownOpen(true);

    searchNearbyHospitals(trimmed, coords.lat, coords.lon, controller.signal)
      .then((items) => {
        if (controller.signal.aborted || reqId !== requestSeqRef.current) {
          return;
        }
        setResults(items);
        setHasSearched(true);
        setSearching(false);
      })
      .catch((err: unknown) => {
        const isAbort =
          err instanceof Error && err.name === "AbortError";
        if (
          isAbort ||
          controller.signal.aborted ||
          reqId !== requestSeqRef.current
        ) {
          return;
        }
        setResults([]);
        setHasSearched(true);
        setSearching(false);
        setSearchError(
          "Could not load nearby hospitals. You can enter details manually.",
        );
      });
  }, [debouncedName, coords, manualMode, selected]);

  const handleNameChange = (text: string) => {
    setSelected(false);
    setManualMode(false);
    onChange({ name: text, city });
  };

  const handleSelectHospital = (hospital: HospitalResult) => {
    abortControllerRef.current?.abort();
    setSelected(true);
    setDropdownOpen(false);
    setResults([]);
    setHasSearched(false);
    setSearchError(null);
    onChange({ name: hospital.name, city: hospital.city });
    Keyboard.dismiss();
  };

  const handleEnterManually = () => {
    abortControllerRef.current?.abort();
    setManualMode(true);
    setDropdownOpen(false);
    setSearching(false);
    setSearchError(null);
  };

  return (
    <View>
      <Text className="mb-1.5 text-sm font-semibold text-text">
        Hospital / Clinic Name <Text className="text-primary">*</Text>
      </Text>
      <TextInput
        className={`rounded-xl border bg-white px-4 py-3 text-sm text-text ${
          nameError ? "mb-1 border-error" : "mb-3 border-border"
        }`}
        placeholder="e.g., Apollo Hospital"
        placeholderTextColor="#9CA3AF"
        value={name}
        onChangeText={handleNameChange}
        onBlur={onBlurName}
        maxLength={120}
        editable={editable}
      />

      {nameError ? (
        <Text className="mb-3 text-xs font-medium text-error">{nameError}</Text>
      ) : null}

      {coords === null && (
        <Text className="-mt-1.5 mb-3 text-xs text-muted">
          Location unavailable, enter hospital manually
        </Text>
      )}

      {dropdownOpen && coords !== null && !manualMode && (
        <View className="mb-3 rounded-xl border border-border bg-white">
          {searching && (
            <Text className="px-4 py-3 text-sm text-muted">Searching…</Text>
          )}

          {!searching && searchError && (
            <Text className="px-4 py-3 text-sm text-error">{searchError}</Text>
          )}

          {!searching && !searchError && hasSearched && results.length === 0 && (
            <Text className="px-4 py-3 text-sm text-muted">
              No hospitals found nearby
            </Text>
          )}

          {!searching &&
            !searchError &&
            results.slice(0, 8).map((hospital, index) => (
              <Pressable
                key={hospital.id}
                accessibilityRole="button"
                accessibilityLabel={`Select ${hospital.name}`}
                onPress={() => handleSelectHospital(hospital)}
                className={`px-4 py-3 active:bg-red-50 ${
                  index > 0 ? "border-t border-border" : ""
                }`}
              >
                <View className="flex-row items-center justify-between gap-2">
                  <Text
                    className="flex-1 text-sm font-bold text-text"
                    numberOfLines={1}
                  >
                    {hospital.name}
                  </Text>
                  <Text className="text-xs font-semibold text-primary">
                    {hospital.distanceKm.toFixed(1)} km away
                  </Text>
                </View>
                <Text className="mt-0.5 text-xs text-muted" numberOfLines={2}>
                  {hospital.address || "Address not available"}
                </Text>
              </Pressable>
            ))}

          <Pressable
            accessibilityRole="button"
            onPress={handleEnterManually}
            className="border-t border-border px-4 py-2.5 active:bg-red-50"
          >
            <Text className="text-xs font-semibold text-primary">
              Not listed? Enter manually
            </Text>
          </Pressable>
        </View>
      )}

      <Text className="mb-1.5 text-sm font-semibold text-text">
        Area / City <Text className="text-primary">*</Text>
      </Text>
      <TextInput
        className={`rounded-xl border bg-white px-4 py-3 text-sm text-text ${
          cityError ? "mb-1 border-error" : "mb-4 border-border"
        }`}
        placeholder="e.g., Indiranagar, Bengaluru"
        placeholderTextColor="#9CA3AF"
        value={city}
        onChangeText={(text) => onChange({ name, city: text })}
        onBlur={onBlurCity}
        maxLength={100}
        editable={editable}
      />

      {cityError ? (
        <Text className="mb-4 text-xs font-medium text-error">{cityError}</Text>
      ) : null}
    </View>
  );
}
