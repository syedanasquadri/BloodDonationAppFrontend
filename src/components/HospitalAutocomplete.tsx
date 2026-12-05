import { useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, Text, TextInput, View } from "react-native";
import { useDebounce } from "@/hooks/use-debounce";
import {
  MAX_SUGGESTIONS,
  searchHospitals,
  type HospitalResult,
} from "@/lib/hospitals";

const MIN_QUERY_LENGTH = 3;
// Leaves time for a tap on a suggestion to register before the list closes.
const BLUR_DELAY_MS = 200;

export interface HospitalAutocompleteProps {
  coords: { lat: number; lon: number } | null;
  name: string;
  city: string;
  onChange: (v: { name: string; city: string }) => void;
  nameError?: string | null;
  cityError?: string | null;
  onBlurName?: () => void;
  onBlurCity?: () => void;
  /** Called when either field is tapped, so the form can scroll it into view. */
  onFieldFocus?: () => void;
  editable?: boolean;
}

/**
 * A normal text field that also suggests hospitals. Any name can be typed, so
 * nothing is shown when there are no suggestions or the search fails.
 */
export default function HospitalAutocomplete({
  coords,
  name,
  city,
  onChange,
  nameError,
  cityError,
  onBlurName,
  onBlurCity,
  onFieldFocus,
  editable = true,
}: HospitalAutocompleteProps) {
  const debouncedName = useDebounce(name, 600);

  const [results, setResults] = useState<HospitalResult[]>([]);
  const [focused, setFocused] = useState(false);
  const [selected, setSelected] = useState(false);
  const filledCityRef = useRef<string | null>(null);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(blurTimerRef.current), []);

  const lat = coords?.lat;
  const lon = coords?.lon;
  useEffect(() => {
    const query = debouncedName.trim();
    // Wait until typing has paused.
    if (selected || debouncedName !== name || query.length < MIN_QUERY_LENGTH) {
      return;
    }

    const controller = new AbortController();
    const searchCoords =
      lat !== undefined && lon !== undefined ? { lat, lon } : null;
    searchHospitals(query, searchCoords, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setResults(items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setResults([]);
      });

    return () => controller.abort();
  }, [debouncedName, name, lat, lon, selected]);

  const suggestions =
    focused && !selected && name.trim().length >= MIN_QUERY_LENGTH
      ? results.slice(0, MAX_SUGGESTIONS)
      : [];

  const handleNameChange = (text: string) => {
    setSelected(false);
    // Starting again with another hospital: drop the city filled in for the last one.
    const startingOver = text.trim() === "" && city === filledCityRef.current;
    onChange({ name: text, city: startingOver ? "" : city });
  };

  const handleFocus = () => {
    clearTimeout(blurTimerRef.current);
    setFocused(true);
    onFieldFocus?.();
  };

  const handleBlur = () => {
    blurTimerRef.current = setTimeout(() => setFocused(false), BLUR_DELAY_MS);
    onBlurName?.();
  };

  const handleSelectHospital = (hospital: HospitalResult) => {
    setSelected(true);
    setResults([]);
    filledCityRef.current = hospital.city || null;
    onChange({ name: hospital.name, city: hospital.city || city });
    Keyboard.dismiss();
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
        placeholder="Type the hospital name"
        placeholderTextColor="#9CA3AF"
        value={name}
        onChangeText={handleNameChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        maxLength={120}
        editable={editable}
      />

      {nameError ? (
        <Text className="mb-3 text-xs font-medium text-error">{nameError}</Text>
      ) : null}

      {suggestions.length > 0 && (
        <View className="mb-3 overflow-hidden rounded-xl border border-border bg-white">
          {suggestions.map((hospital, index) => (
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
                {hospital.distanceKm !== null ? (
                  <Text className="text-xs font-semibold text-primary">
                    {hospital.distanceKm < 1
                      ? "< 1 km"
                      : `${Math.round(hospital.distanceKm)} km`}
                  </Text>
                ) : null}
              </View>
              {hospital.address ? (
                <Text className="mt-0.5 text-xs text-muted" numberOfLines={1}>
                  {hospital.address}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      )}

      <Text className="mb-1.5 text-sm font-semibold text-text">
        Area / City <Text className="text-primary">*</Text>
      </Text>
      <TextInput
        className={`rounded-xl border bg-white px-4 py-3 text-sm text-text ${
          cityError ? "mb-1 border-error" : "mb-4 border-border"
        }`}
        placeholder="Type the town or city"
        placeholderTextColor="#9CA3AF"
        value={city}
        onChangeText={(text) => onChange({ name, city: text })}
        onFocus={onFieldFocus}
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
