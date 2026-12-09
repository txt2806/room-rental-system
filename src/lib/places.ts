import { getPublicRooms, getSiteSettings } from "@/lib/repository";
import { RATE_LIMITERS, consumeRateLimit, logSecurityEvent } from "@/lib/security";

// Circuit breaker chống Wallet DoS trên Google Maps Places API trả phí
async function allowGooglePlacesBillingCall(surface: string): Promise<boolean> {
  const dummyReq = new Request("http://localhost/internal/google-places");
  const budget = await consumeRateLimit(dummyReq, RATE_LIMITERS.googlePlacesGlobalBudget, "global");
  if (!budget.allowed) {
    logSecurityEvent({
      event: "UPSTREAM_BILLING_GUARD_TRIPPED",
      path: surface,
      reason: "Google Places global budget exceeded — falling back to OSM/local",
    });
    return false;
  }
  return true;
}

export interface PlaceSuggestion {
  id: string;
  source: "google" | "osm" | "local";
  mainText: string;
  secondaryText: string;
  fullText: string;
  lat: number | null;
  lng: number | null;
  placeId?: string;
  category?: string;
  address?: string;
  district?: string;
  city?: string;
}

export interface PlaceDetails {
  placeId: string;
  mainText: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  address?: string;
  district?: string;
  city?: string;
}

export interface ReverseGeocodeResult {
  address: string;
  district: string;
  city: string;
  displayName: string;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 1000;
const autocompleteCache = new Map<string, CacheEntry<{ suggestions: PlaceSuggestion[]; provider: string }>>();
const detailsCache = new Map<string, CacheEntry<PlaceDetails>>();
const reverseCache = new Map<string, CacheEntry<ReverseGeocodeResult>>();

function cleanVnAdminName(value?: string | null): string {
  if (!value) return "";
  return value
    .replace(/^(Thành phố|TP\.?\s*|Tỉnh|Quận|Huyện|Thị xã)\s+/i, "")
    .trim();
}

function setCache<T>(store: Map<string, CacheEntry<T>>, key: string, value: T) {
  if (store.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey !== undefined) store.delete(oldestKey);
  }
  store.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function getCache<T>(store: Map<string, CacheEntry<T>>, key: string): T | null {
  const hit = store.get(key);
  if (!hit) return null;
  if (hit.expiresAt < Date.now()) {
    store.delete(key);
    return null;
  }
  return hit.value;
}

function normalizeVi(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLocaleLowerCase("vi")
    .trim();
}

async function searchLocalPlaces(query: string): Promise<PlaceSuggestion[]> {
  const [rooms, settings] = await Promise.all([getPublicRooms(), getSiteSettings()]);
  const normQ = normalizeVi(query);
  if (!normQ) return [];

  const seen = new Set<string>();
  const results: PlaceSuggestion[] = [];

  const pushUnique = (item: PlaceSuggestion) => {
    const key = normalizeVi(`${item.mainText}|${item.secondaryText}`);
    if (seen.has(key)) return;
    seen.add(key);
    results.push(item);
  };

  for (const room of rooms) {
    // Khớp quận / khu vực
    if (normalizeVi(room.district).includes(normQ) || normalizeVi(room.city).includes(normQ)) {
      pushUnique({
        id: `local-district-${normalizeVi(room.district)}`,
        source: "local",
        mainText: room.district,
        secondaryText: `${room.city} · Khu vực có phòng trên ${settings.brandName || "HT Apartment"}`,
        fullText: `${room.district}, ${room.city}`,
        lat: room.latitude,
        lng: room.longitude,
        category: "Khu vực",
        district: room.district,
        city: room.city,
      });
    }

    // Khớp địa điểm lân cận (trường học, bến xe, tuyến đường...)
    for (const nearby of room.nearby) {
      if (normalizeVi(nearby.label).includes(normQ)) {
        pushUnique({
          id: `local-nearby-${room.id}-${normalizeVi(nearby.label)}`,
          source: "local",
          mainText: nearby.label,
          secondaryText: `${room.district}, ${room.city} · Gần phòng ${room.code}`,
          fullText: `${nearby.label}, ${room.district}, ${room.city}`,
          lat: room.latitude,
          lng: room.longitude,
          category: "Điểm gần phòng",
          district: room.district,
          city: room.city,
        });
      }
    }

    // Khớp địa chỉ / tên phòng
    if (normalizeVi(room.address).includes(normQ) || normalizeVi(room.title).includes(normQ)) {
      pushUnique({
        id: `local-room-${room.id}`,
        source: "local",
        mainText: room.address,
        secondaryText: `${room.district}, ${room.city} · ${room.code}`,
        fullText: `${room.address}, ${room.district}`,
        lat: room.latitude,
        lng: room.longitude,
        category: "Địa chỉ phòng",
        address: room.address,
        district: room.district,
        city: room.city,
      });
    }
  }

  return results.slice(0, 4);
}

async function searchGooglePlaces(
  query: string,
  biasLat: number,
  biasLng: number,
  apiKey: string,
): Promise<PlaceSuggestion[]> {
  if (!(await allowGooglePlacesBillingCall("/api/places/autocomplete"))) {
    return [];
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const response = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask":
          "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat.mainText.text,suggestions.placePrediction.structuredFormat.secondaryText.text,suggestions.placePrediction.types",
      },
      body: JSON.stringify({
        input: query,
        languageCode: "vi",
        includedRegionCodes: ["VN"],
        locationBias: {
          circle: {
            center: { latitude: biasLat, longitude: biasLng },
            radius: 20000,
          },
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) return [];

    const payload = (await response.json()) as {
      suggestions?: Array<{
        placePrediction?: {
          placeId?: string;
          text?: { text?: string };
          structuredFormat?: {
            mainText?: { text?: string };
            secondaryText?: { text?: string };
          };
          types?: string[];
        };
      }>;
    };

    const list: PlaceSuggestion[] = [];
    for (const entry of payload.suggestions ?? []) {
      const pred = entry.placePrediction;
      if (!pred?.placeId) continue;
      const mainText = pred.structuredFormat?.mainText?.text || pred.text?.text || "";
      if (!mainText) continue;
      const secondaryText = pred.structuredFormat?.secondaryText?.text || "Việt Nam";
      list.push({
        id: `google-${pred.placeId}`,
        source: "google",
        placeId: pred.placeId,
        mainText,
        secondaryText,
        fullText: pred.text?.text || `${mainText}, ${secondaryText}`,
        lat: null,
        lng: null,
        category: "Google Maps",
      });
    }
    return list.slice(0, 6);
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

async function searchOsmPhotonPlaces(
  query: string,
  biasLat: number,
  biasLng: number,
): Promise<PlaceSuggestion[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const params = new URLSearchParams({
      q: query,
      lat: String(biasLat),
      lon: String(biasLng),
      limit: "6",
      bbox: "102.1,8.1,109.5,23.4",
    });

    const response = await fetch(`https://photon.komoot.io/api/?${params.toString()}`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });

    if (!response.ok) return [];

    const payload = (await response.json()) as {
      features?: Array<{
        geometry?: { coordinates?: [number, number] };
        properties?: {
          osm_id?: number;
          name?: string;
          street?: string;
          housenumber?: string;
          district?: string;
          suburb?: string;
          city?: string;
          state?: string;
          country?: string;
          osm_value?: string;
        };
      }>;
    };

    const list: PlaceSuggestion[] = [];
    const seen = new Set<string>();

    for (const feature of payload.features ?? []) {
      const coords = feature.geometry?.coordinates;
      const props = feature.properties;
      if (!coords || coords.length < 2 || !props) continue;

      const [lng, lat] = coords;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      const mainText =
        props.name ||
        [props.housenumber, props.street].filter(Boolean).join(" ") ||
        props.district ||
        props.city ||
        "";
      if (!mainText) continue;

      const secondaryParts = [
        props.street && props.street !== mainText ? props.street : null,
        props.suburb || props.district,
        props.city || props.state,
      ].filter((part, idx, arr): part is string => Boolean(part) && part !== mainText && arr.indexOf(part) === idx);

      const secondaryText = secondaryParts.join(", ") || "Việt Nam";
      const dedupeKey = normalizeVi(`${mainText}|${secondaryText}`);
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const streetAddress = [props.housenumber, props.street].filter(Boolean).join(" ").trim() || mainText;
      const district = cleanVnAdminName(props.district || props.suburb);
      const city = cleanVnAdminName(props.city || props.state);

      list.push({
        id: `osm-${props.osm_id ?? `${lat.toFixed(5)}-${lng.toFixed(5)}`}`,
        source: "osm",
        mainText,
        secondaryText,
        fullText: `${mainText}, ${secondaryText}`,
        lat,
        lng,
        category: props.osm_value === "university" ? "Trường học" : "Bản đồ",
        address: streetAddress,
        district: district || undefined,
        city: city || undefined,
      });
    }

    return list.slice(0, 6);
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

async function searchOsmNominatimPlaces(query: string): Promise<PlaceSuggestion[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const params = new URLSearchParams({
      q: query,
      format: "jsonv2",
      addressdetails: "1",
      countrycodes: "vn",
      "accept-language": "vi",
      limit: "5",
    });

    const response = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      headers: {
        Accept: "application/json",
        "User-Agent": "HT-Apartment-Admin-Geocoder/1.0",
      },
      signal: controller.signal,
    });

    if (!response.ok) return [];

    const payload = (await response.json()) as Array<{
      place_id?: number;
      lat?: string;
      lon?: string;
      name?: string;
      display_name?: string;
      address?: {
        house_number?: string;
        road?: string;
        neighbourhood?: string;
        quarter?: string;
        suburb?: string;
        city_district?: string;
        county?: string;
        town?: string;
        city?: string;
        state?: string;
      };
    }>;

    const list: PlaceSuggestion[] = [];
    for (const item of payload ?? []) {
      const lat = Number(item.lat);
      const lng = Number(item.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      const addr = item.address ?? {};
      const streetLine =
        [addr.house_number, addr.road].filter(Boolean).join(" ").trim() ||
        item.name?.trim() ||
        addr.neighbourhood ||
        addr.quarter ||
        addr.suburb ||
        "";
      const district = cleanVnAdminName(addr.city_district || addr.county || addr.town || addr.suburb);
      const city = cleanVnAdminName(addr.city || addr.state);
      const mainText = streetLine || district || city;
      if (!mainText) continue;

      const secondaryParts = [addr.suburb && addr.suburb !== mainText ? addr.suburb : null, district, city].filter(
        (part, idx, arr): part is string => Boolean(part) && part !== mainText && arr.indexOf(part) === idx,
      );
      const secondaryText = secondaryParts.join(", ") || "Việt Nam";

      list.push({
        id: `nominatim-${item.place_id ?? `${lat.toFixed(5)}-${lng.toFixed(5)}`}`,
        source: "osm",
        mainText,
        secondaryText,
        fullText: item.display_name || `${mainText}, ${secondaryText}`,
        lat,
        lng,
        category: "Địa chỉ OSM",
        address: streetLine || mainText,
        district: district || undefined,
        city: city || undefined,
      });
    }

    return list.slice(0, 5);
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

export async function reverseGeocodeCoords(lat: number, lng: number): Promise<ReverseGeocodeResult | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null;
  }

  const cacheKey = `${lat.toFixed(5)}|${lng.toFixed(5)}`;
  const cached = getCache(reverseCache, cacheKey);
  if (cached) return cached;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const params = new URLSearchParams({
      format: "jsonv2",
      addressdetails: "1",
      "accept-language": "vi",
      zoom: "18",
      lat: String(lat),
      lon: String(lng),
    });

    const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`, {
      headers: {
        Accept: "application/json",
        "User-Agent": "HT-Apartment-Admin-Geocoder/1.0",
      },
      signal: controller.signal,
    });

    if (!response.ok) return null;

    const payload = (await response.json()) as {
      display_name?: string;
      name?: string;
      address?: {
        house_number?: string;
        road?: string;
        neighbourhood?: string;
        quarter?: string;
        suburb?: string;
        city_district?: string;
        county?: string;
        town?: string;
        city?: string;
        state?: string;
      };
    };

    const addr = payload.address ?? {};
    const streetParts = [addr.house_number, addr.road].filter(Boolean).join(" ").trim();
    const fallbackStreet =
      payload.name?.trim() || addr.neighbourhood || addr.quarter || addr.suburb || "";
    const address = streetParts || fallbackStreet;
    const district = cleanVnAdminName(addr.city_district || addr.county || addr.town || addr.suburb);
    const city = cleanVnAdminName(addr.city || addr.state);

    const displayName =
      [address, district, city].filter(Boolean).join(", ") ||
      payload.display_name ||
      `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

    const result: ReverseGeocodeResult = {
      address,
      district,
      city,
      displayName,
    };

    setCache(reverseCache, cacheKey, result);
    return result;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function autocompletePlaces(
  query: string,
  biasLat: number,
  biasLng: number,
): Promise<{ suggestions: PlaceSuggestion[]; provider: string }> {
  const trimmed = query.trim();
  if (!trimmed) return { suggestions: [], provider: "none" };

  const cacheKey = `${normalizeVi(trimmed)}|${biasLat.toFixed(2)}|${biasLng.toFixed(2)}`;
  const cached = getCache(autocompleteCache, cacheKey);
  if (cached) return cached;

  // Tầng 1: Tra ngay địa điểm thực tế từ danh sách phòng trong PostgreSQL
  const localMatches = await searchLocalPlaces(trimmed);
  const hasStreetNumberOrAlley = /\d|ngo|ngach|hem/.test(normalizeVi(trimmed));

  if (!hasStreetNumberOrAlley && localMatches.length >= 3) {
    const fastResult = { suggestions: localMatches.slice(0, 7), provider: "local" };
    setCache(autocompleteCache, cacheKey, fastResult);
    return fastResult;
  }

  // Tầng 2 (Fallback + cache 30 phút): Google Places (nếu cấu hình key) hoặc OpenStreetMap Photon
  const googleApiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  let remote = googleApiKey
    ? await searchGooglePlaces(trimmed, biasLat, biasLng, googleApiKey)
    : await searchOsmPhotonPlaces(trimmed, biasLat, biasLng);
  let provider = googleApiKey ? "google+local" : "osm+local";

  if (googleApiKey && remote.length === 0) {
    remote = await searchOsmPhotonPlaces(trimmed, biasLat, biasLng);
    provider = remote.length > 0 ? "osm+local" : "local";
  }

  // Fallback sang OSM Nominatim khi Photon không tìm ra địa chỉ số nhà/ngõ chi tiết ở Việt Nam
  if (remote.length < 2 && trimmed.length >= 3) {
    const nominatimMatches = await searchOsmNominatimPlaces(trimmed);
    if (nominatimMatches.length > 0) {
      remote = [...remote, ...nominatimMatches];
      provider = provider === "local" ? "nominatim+local" : `${provider}+nominatim`;
    }
  }

  const seen = new Set<string>();
  const merged: PlaceSuggestion[] = [];

  for (const item of [...localMatches, ...remote]) {
    const key = normalizeVi(`${item.mainText}|${item.secondaryText}`);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
    if (merged.length >= 7) break;
  }

  const result = { suggestions: merged, provider };
  setCache(autocompleteCache, cacheKey, result);
  return result;
}

export async function resolveGooglePlaceDetails(placeId: string): Promise<PlaceDetails | null> {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  const cleanId = placeId.trim();
  if (!apiKey || !/^[A-Za-z0-9_-]{8,200}$/.test(cleanId)) return null;

  const cached = getCache(detailsCache, cleanId);
  if (cached) return cached;

  if (!(await allowGooglePlacesBillingCall("/api/places/details"))) {
    return null;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const response = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
      headers: {
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "id,displayName,formattedAddress,location,addressComponents",
      },
      signal: controller.signal,
    });

    if (!response.ok) return null;

    const payload = (await response.json()) as {
      id?: string;
      displayName?: { text?: string };
      formattedAddress?: string;
      location?: { latitude?: number; longitude?: number };
      addressComponents?: Array<{
        longText?: string;
        types?: string[];
      }>;
    };

    const lat = payload.location?.latitude;
    const lng = payload.location?.longitude;
    if (typeof lat !== "number" || typeof lng !== "number") return null;

    const comps = payload.addressComponents ?? [];
    const pickComp = (types: string[]) =>
      comps.find((c) => c.types?.some((t) => types.includes(t)))?.longText?.trim() ?? "";

    const streetNumber = pickComp(["street_number"]);
    const route = pickComp(["route"]);
    const address =
      [streetNumber, route].filter(Boolean).join(" ").trim() ||
      payload.displayName?.text?.trim() ||
      undefined;
    const district = cleanVnAdminName(
      pickComp(["administrative_area_level_2", "sublocality_level_1", "locality"]),
    );
    const city = cleanVnAdminName(pickComp(["administrative_area_level_1"]));

    const details: PlaceDetails = {
      placeId: payload.id || placeId,
      mainText: payload.displayName?.text || payload.formattedAddress || "",
      formattedAddress: payload.formattedAddress || payload.displayName?.text || "",
      lat,
      lng,
      address,
      district: district || undefined,
      city: city || undefined,
    };

    setCache(detailsCache, placeId, details);
    return details;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
