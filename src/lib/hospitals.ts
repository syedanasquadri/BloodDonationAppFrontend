export type HospitalResult = {
  id: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lon: number;
  distanceKm: number;
};

export const SEARCH_RADIUS_M = 50000;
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

function buildAddress(props: PhotonProperties): string {
  const parts = [
    props.housenumber,
    props.street,
    props.locality || props.district,
    props.city,
    props.state,
    props.postcode,
  ]
    .map((part) => (typeof part === "string" ? part.trim() : ""))
    .filter(Boolean);

  return parts.join(", ");
}

function createAbortError(): Error {
  const err = new Error("The operation was aborted.");
  err.name = "AbortError";
  return err;
}

export async function searchNearbyHospitals(
  query: string,
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<HospitalResult[]> {
  if (signal?.aborted) {
    throw createAbortError();
  }

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return [];
  }

  const trimmedQuery = query.trim();
  const cacheKey = `${trimmedQuery.toLowerCase()}|${lat.toFixed(2)}|${lon.toFixed(2)}`;
  const cached = searchCache.get(cacheKey);
  if (cached) {
    if (Date.now() - cached.timestamp < CACHE_TTL_MS) {
      return cached.results;
    }
    searchCache.delete(cacheKey);
  }

  const radiusKm = SEARCH_RADIUS_M / 1000;
  const deltaLat = radiusKm / 111.32;
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const deltaLon = cosLat > 1e-6 ? radiusKm / (111.32 * cosLat) : 180;
  const clamp = (value: number, min: number, max: number) =>
    Math.min(Math.max(value, min), max);
  const minLon = clamp(lon - deltaLon, -180, 180);
  const minLat = clamp(lat - deltaLat, -90, 90);
  const maxLon = clamp(lon + deltaLon, -180, 180);
  const maxLat = clamp(lat + deltaLat, -90, 90);

  const url = `${PHOTON_URL}?q=${encodeURIComponent(trimmedQuery)}&lat=${lat}&lon=${lon}&bbox=${minLon.toFixed(6)},${minLat.toFixed(6)},${maxLon.toFixed(6)},${maxLat.toFixed(6)}&osm_tag=amenity:hospital&limit=20`;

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
        "User-Agent": "BloodConnect/1.0 (abbusufiyan753@gmail.com)",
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

  const features = Array.isArray(data.features) ? data.features : [];
  const deduped = new Map<string, HospitalResult>();

  for (const feature of features) {
    const props = feature.properties;
    const name = props?.name?.trim();
    if (!name) continue;

    const coords = feature.geometry?.coordinates;
    const elLon = coords?.[0];
    const elLat = coords?.[1];

    if (
      typeof elLat !== "number" ||
      typeof elLon !== "number" ||
      !Number.isFinite(elLat) ||
      !Number.isFinite(elLon)
    ) {
      continue;
    }

    const distanceKm = haversineKm(lat, lon, elLat, elLon);
    if (distanceKm > SEARCH_RADIUS_M / 1000) {
      continue;
    }

    const id =
      props?.osm_type && props?.osm_id !== undefined
        ? `${props.osm_type}/${props.osm_id}`
        : `${elLat.toFixed(6)},${elLon.toFixed(6)}:${name}`;

    if (deduped.has(id)) {
      continue;
    }

    const city = (
      props?.city ||
      props?.district ||
      props?.county ||
      ""
    ).trim();

    deduped.set(id, {
      id,
      name,
      address: buildAddress(props ?? {}),
      city,
      lat: elLat,
      lon: elLon,
      distanceKm,
    });
  }

  const results = Array.from(deduped.values()).sort(
    (a, b) => a.distanceKm - b.distanceKm,
  );

  searchCache.set(cacheKey, { timestamp: Date.now(), results });
  return results;
}
