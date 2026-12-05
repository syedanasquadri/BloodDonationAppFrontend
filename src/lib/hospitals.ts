export type HospitalResult = {
  id: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lon: number;
  /** Null when the user's location is unknown. */
  distanceKm: number | null;
};

export const MAX_SUGGESTIONS = 5;
const NEARBY_RADIUS_KM = 50;
// Wide enough to include the big city hospitals that small-town patients are sent to.
const WIDE_RADIUS_KM = 300;
// Map data for Hyderabad gives a ward instead of the city name.
const HYDERABAD = { lat: 17.4, lon: 78.47, radiusKm: 30 };
// Entries with no real name are no use as suggestions.
const GENERIC_NAMES = new Set(["hospital", "clinic", "government hospital"]);
const INDIA_BBOX = "68,6,97.5,37.5";
// Hospitals are tagged in several different ways in OpenStreetMap.
const PLACE_TAGS = [
  "amenity:hospital",
  "amenity:clinic",
  "healthcare:hospital",
  "healthcare:clinic",
  "healthcare:blood_donation",
  "healthcare:blood_bank",
  "building:hospital",
];
const CACHE_TTL_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 12000;
const PHOTON_URL = "https://photon.komoot.io/api/";

type PhotonProperties = {
  osm_type?: string;
  osm_id?: number;
  name?: string;
  housenumber?: string;
  street?: string;
  locality?: string;
  district?: string;
  city?: string;
  county?: string;
  state?: string;
  postcode?: string;
};

type PhotonFeature = {
  geometry?: {
    coordinates?: number[];
  };
  properties?: PhotonProperties;
};

type PhotonResponse = {
  features?: PhotonFeature[];
};

const searchCache = new Map<
  string,
  { timestamp: number; results: HospitalResult[] }
>();

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  if (lat1 === lat2 && lon1 === lon2) {
    return 0;
  }

  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

const clean = (part?: string): string => part?.trim() ?? "";

function describePlace(
  props: PhotonProperties,
  lat: number,
  lon: number,
): { address: string; city: string } {
  // "Ward 50 Begum Bazar" -> "Begum Bazar"
  const area = clean(
    props.locality || props.district?.replace(/^ward\s+\d+\s*/i, ""),
  );
  // "Nampally mandal" -> "Nampally"
  const county = clean(
    props.county?.replace(/\s+(mandal|taluka?|taluku|tehsil|subdistrict)$/i, ""),
  );
  const inHyderabad =
    !props.city &&
    haversineKm(HYDERABAD.lat, HYDERABAD.lon, lat, lon) <= HYDERABAD.radiusKm;
  const town = inHyderabad ? "Hyderabad" : clean(props.city) || county || area;

  const address = [clean(props.street), area, town, clean(props.state)].filter(
    (part, index, parts) => part && parts.indexOf(part) === index,
  );

  return {
    address: address.join(", "),
    city: inHyderabad && area ? `${area}, ${town}` : town,
  };
}

function createAbortError(): Error {
  const err = new Error("The operation was aborted.");
  err.name = "AbortError";
  return err;
}

const normalize = (text: string): string =>
  text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

function getSearchArea(
  { lat, lon }: { lat: number; lon: number },
  radiusKm: number,
): string {
  const deltaLat = radiusKm / 111.32;
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const deltaLon = cosLat > 1e-6 ? radiusKm / (111.32 * cosLat) : 180;
  const clamp = (value: number, min: number, max: number) =>
    Math.min(Math.max(value, min), max);
  const bbox = [
    clamp(lon - deltaLon, -180, 180),
    clamp(lat - deltaLat, -90, 90),
    clamp(lon + deltaLon, -180, 180),
    clamp(lat + deltaLat, -90, 90),
  ]
    .map((value) => value.toFixed(6))
    .join(",");

  return `&lat=${lat}&lon=${lon}&bbox=${bbox}`;
}

async function fetchPlaces(
  query: string,
  searchArea: string,
  signal?: AbortSignal,
): Promise<PhotonFeature[]> {
  const tags = PLACE_TAGS.map((tag) => `&osm_tag=${tag}`).join("");
  const url = `${PHOTON_URL}?q=${encodeURIComponent(query)}${searchArea}${tags}&lang=en&limit=20`;

  const requestController = new AbortController();
  let timedOut = false;

  const onCallerAbort = () => {
    requestController.abort();
  };
  signal?.addEventListener("abort", onCallerAbort, { once: true });

  const timeoutId = setTimeout(() => {
    timedOut = true;
    requestController.abort();
  }, TIMEOUT_MS);

  let data: PhotonResponse;
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "DUA-BloodDonation/1.0",
      },
      signal: requestController.signal,
    });

    const contentType = response.headers.get("content-type") ?? "";
    if (!response.ok || !contentType.toLowerCase().includes("json")) {
      const rawBody = await response.text().catch(() => "");
      console.warn(
        `[hospitals] Photon request failed: status=${response.status}, body=${rawBody.slice(0, 200)}`,
      );
      throw new Error(
        `Photon API request failed with status ${response.status}`,
      );
    }

    data = (await response.json()) as PhotonResponse;
  } catch (err: unknown) {
    if (signal?.aborted) {
      if (err instanceof Error && err.name === "AbortError") {
        throw err;
      }
      throw createAbortError();
    }

    if (timedOut) {
      const timeoutError = new Error(
        `Photon API request timed out after ${TIMEOUT_MS}ms`,
      );
      console.warn(`[hospitals] ${timeoutError.message}`);
      throw timeoutError;
    }

    throw err;
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener("abort", onCallerAbort);
  }

  return Array.isArray(data.features) ? data.features : [];
}

/** Cleans up the raw places. Names containing every typed word come first, then the nearest. */
function rankHospitals(
  features: PhotonFeature[],
  query: string,
  coords: { lat: number; lon: number } | null,
): { results: HospitalResult[]; fullMatches: number } {
  const deduped = new Map<string, HospitalResult>();

  for (const feature of features) {
    const props = feature.properties;
    const name = props?.name?.trim();
    if (!name || GENERIC_NAMES.has(normalize(name))) continue;

    const position = feature.geometry?.coordinates;
    const elLon = position?.[0];
    const elLat = position?.[1];

    if (
      typeof elLat !== "number" ||
      typeof elLon !== "number" ||
      !Number.isFinite(elLat) ||
      !Number.isFinite(elLon)
    ) {
      continue;
    }

    const distanceKm = coords
      ? haversineKm(coords.lat, coords.lon, elLat, elLon)
      : null;

    const id =
      props?.osm_type && props?.osm_id !== undefined
        ? `${props.osm_type}/${props.osm_id}`
        : `${elLat.toFixed(6)},${elLon.toFixed(6)}:${name}`;

    const { address, city } = describePlace(props ?? {}, elLat, elLon);

    // The same hospital is often mapped more than once.
    const placeKey = `${normalize(name)}|${normalize(city)}`;
    if (deduped.has(placeKey)) {
      continue;
    }

    deduped.set(placeKey, {
      id,
      name,
      address,
      city,
      lat: elLat,
      lon: elLon,
      distanceKm,
    });
  }

  const words = normalize(query).split(" ");
  const isFullMatch = (hospital: HospitalResult) => {
    const text = normalize(`${hospital.name} ${hospital.city}`);
    return words.every((word) => text.includes(word));
  };
  const byDistance = Array.from(deduped.values()).sort(
    (a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0),
  );
  const matches = byDistance.filter(isFullMatch);

  return {
    results: [...matches, ...byDistance.filter((item) => !matches.includes(item))],
    fullMatches: matches.length,
  };
}

/** Suggests hospitals matching the typed text, nearest first when the location is known. */
export async function searchHospitals(
  query: string,
  coords: { lat: number; lon: number } | null,
  signal?: AbortSignal,
): Promise<HospitalResult[]> {
  if (signal?.aborted) {
    throw createAbortError();
  }

  const trimmedQuery = query.trim();
  const cacheKey = `${trimmedQuery.toLowerCase()}|${coords ? `${coords.lat.toFixed(2)}|${coords.lon.toFixed(2)}` : "none"}`;
  const cached = searchCache.get(cacheKey);
  if (cached) {
    if (Date.now() - cached.timestamp < CACHE_TTL_MS) {
      return cached.results;
    }
    searchCache.delete(cacheKey);
  }

  const firstArea = coords
    ? getSearchArea(coords, NEARBY_RADIUS_KM)
    : `&bbox=${INDIA_BBOX}`;
  let features = await fetchPlaces(trimmedQuery, firstArea, signal);
  let ranked = rankHospitals(features, trimmedQuery, coords);

  // The search service limits how often it can be used, so only look further when needed.
  if (coords && ranked.fullMatches < MAX_SUGGESTIONS) {
    try {
      const wideArea = getSearchArea(coords, WIDE_RADIUS_KM);
      features = features.concat(await fetchPlaces(trimmedQuery, wideArea, signal));
      ranked = rankHospitals(features, trimmedQuery, coords);
    } catch (err) {
      if (signal?.aborted) throw err;
      return ranked.results;
    }
  }

  searchCache.set(cacheKey, { timestamp: Date.now(), results: ranked.results });
  return ranked.results;
}
