export type HospitalResult = {
  id: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lon: number;
  distanceKm: number;
};

export const SEARCH_RADIUS_M = 10000;
const CACHE_TTL_MS = 5 * 60 * 1000;
const OVERPASS_URL = "https://overpass-api.de/api/interpreter";

type OverpassElement = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: {
    lat: number;
    lon: number;
  };
  tags?: Record<string, string>;
};

type OverpassResponse = {
  elements?: OverpassElement[];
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

function escapeOverpassRegex(input: string): string {
  return input
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/"/g, '\\"');
}

function buildAddress(tags: Record<string, string>): string {
  const parts = [
    tags["addr:housenumber"],
    tags["addr:street"],
    tags["addr:suburb"],
    tags["addr:city"] || tags["addr:district"],
    tags["addr:state"],
    tags["addr:postcode"],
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

  const nameFilter =
    trimmedQuery.length > 0
      ? `["name"~"${escapeOverpassRegex(trimmedQuery)}",i]`
      : "";

  const overpassQuery = [
    "[out:json][timeout:15];",
    "(",
    `  nwr["amenity"~"^(hospital|clinic|blood_bank)$"]${nameFilter}(around:${SEARCH_RADIUS_M},${lat},${lon});`,
    `  nwr["healthcare"~"^(hospital|blood_donation)$"]${nameFilter}(around:${SEARCH_RADIUS_M},${lat},${lon});`,
    ");",
    "out center tags 25;",
  ].join("\n");

  const response = await fetch(OVERPASS_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: `data=${encodeURIComponent(overpassQuery)}`,
    signal,
  });

  if (!response.ok) {
    throw new Error(`Overpass API request failed with status ${response.status}`);
  }

  const data = (await response.json()) as OverpassResponse;
  const elements = Array.isArray(data.elements) ? data.elements : [];

  const deduped = new Map<string, HospitalResult>();

  for (const el of elements) {
    const name = el.tags?.name?.trim();
    if (!name) continue;

    const elLat = el.type === "node" ? el.lat : el.center?.lat;
    const elLon = el.type === "node" ? el.lon : el.center?.lon;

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

    const id = `${el.type}/${el.id}`;
    if (deduped.has(id)) {
      continue;
    }

    const tags = el.tags ?? {};
    const city = (
      tags["addr:city"] ||
      tags["addr:suburb"] ||
      tags["addr:district"] ||
      ""
    ).trim();

    deduped.set(id, {
      id,
      name,
      address: buildAddress(tags),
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
