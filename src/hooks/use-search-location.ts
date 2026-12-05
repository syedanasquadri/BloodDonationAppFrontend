import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  getCurrentLocationWithAddress,
  type LocationResult,
} from "@/lib/location";

export type SearchLocation = {
  /** Where the coordinates came from; "none" means donors can't be sorted by distance. */
  source: "gps" | "profile" | "none";
  latitude: number | null;
  longitude: number | null;
  label: string | null;
};

// Looking up the address can be slow, so don't hold up an urgent search.
const MAX_WAIT_MS = 12_000;

const joinPlace = (...parts: (string | null | undefined)[]): string | null => {
  const places: string[] = [];
  for (const part of parts) {
    const place = part?.trim();
    if (place && !places.some((other) => other.includes(place))) {
      places.push(place);
    }
  }
  return places.length > 0 ? places.join(", ") : null;
};

/** The location a donor search will use: the phone's, or the one saved in the profile. */
export function useSearchLocation() {
  const { user } = useAuth();
  const [gps, setGps] = useState<LocationResult | null>(null);
  const [locating, setLocating] = useState(true);
  const latestAttempt = useRef(0);

  const locate = useCallback(async (fresh: boolean): Promise<boolean> => {
    const attempt = ++latestAttempt.current;
    const timeout = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), MAX_WAIT_MS),
    );
    const result = await Promise.race([
      getCurrentLocationWithAddress({ fresh }),
      timeout,
    ]);

    if (attempt !== latestAttempt.current) return true;
    if (result) setGps(result);
    setLocating(false);
    return result !== null;
  }, []);

  useEffect(() => {
    void locate(false);
    return () => {
      // Ignore a result that arrives after leaving the screen.
      latestAttempt.current += 1;
    };
  }, [locate]);

  /** Takes a new GPS reading. Resolves to false when the phone gave no location. */
  const refresh = useCallback(() => {
    setLocating(true);
    return locate(true);
  }, [locate]);

  let location: SearchLocation = {
    source: "none",
    latitude: null,
    longitude: null,
    label: null,
  };
  if (gps) {
    location = {
      source: "gps",
      latitude: gps.latitude,
      longitude: gps.longitude,
      label: joinPlace(gps.address, gps.city) ?? "Your current location",
    };
  } else if (user?.latitude != null && user.longitude != null) {
    location = {
      source: "profile",
      latitude: user.latitude,
      longitude: user.longitude,
      label: joinPlace(user.address, user.city) ?? "Your saved location",
    };
  }

  return { location, locating, refresh };
}
