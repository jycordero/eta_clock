import { GOOGLE_MAPS_API_KEY } from '../config';
import { LatLng, RouteInfo, TravelMode } from '../types';

const DIRECTIONS_URL = 'https://maps.googleapis.com/maps/api/directions/json';
const PLACES_AUTOCOMPLETE_URL =
  'https://maps.googleapis.com/maps/api/place/autocomplete/json';
const PLACE_DETAILS_URL =
  'https://maps.googleapis.com/maps/api/place/details/json';

// ─── Directions ───────────────────────────────────────────────────────────────

export async function getRouteInfo(
  origin: LatLng,
  destination: LatLng,
  mode: TravelMode
): Promise<RouteInfo | null> {
  const params = new URLSearchParams({
    origin: `${origin.latitude},${origin.longitude}`,
    destination: `${destination.latitude},${destination.longitude}`,
    mode,
    departure_time: 'now',
    key: GOOGLE_MAPS_API_KEY,
  });

  try {
    const res = await fetch(`${DIRECTIONS_URL}?${params}`);
    const data = await res.json();

    if (data.status !== 'OK' || !data.routes?.length) return null;

    const leg = data.routes[0].legs[0];
    const durationMinutes = Math.ceil(leg.duration.value / 60);
    const distanceKm = leg.distance.value / 1000;
    const polyline: string = data.routes[0].overview_polyline?.points ?? '';

    let remainingStops: number | undefined;
    if (mode === 'transit') {
      remainingStops = countTransitStops(leg.steps ?? []);
    }

    return { durationMinutes, distanceKm, remainingStops, polyline };
  } catch (err) {
    console.warn('[mapsApi] getRouteInfo error:', err);
    return null;
  }
}

function countTransitStops(steps: any[]): number {
  let total = 0;
  for (const step of steps) {
    if (step.travel_mode === 'TRANSIT' && step.transit_details?.num_stops) {
      total += step.transit_details.num_stops as number;
    }
  }
  return total;
}

// ─── Places ───────────────────────────────────────────────────────────────────

export interface PlacePrediction {
  placeId: string;
  mainText: string;
  secondaryText: string;
  description: string;
}

export async function searchPlaces(
  input: string,
  sessionToken?: string
): Promise<PlacePrediction[]> {
  if (!input.trim()) return [];

  const params = new URLSearchParams({
    input,
    key: GOOGLE_MAPS_API_KEY,
    ...(sessionToken ? { sessiontoken: sessionToken } : {}),
  });

  try {
    const res = await fetch(`${PLACES_AUTOCOMPLETE_URL}?${params}`);
    const data = await res.json();

    if (data.status !== 'OK' && data.status !== 'ZERO_RESULTS') {
      console.warn('[mapsApi] Autocomplete status:', data.status);
    }

    return (data.predictions ?? []).map((p: any) => ({
      placeId: p.place_id,
      mainText: p.structured_formatting?.main_text ?? p.description,
      secondaryText: p.structured_formatting?.secondary_text ?? '',
      description: p.description,
    }));
  } catch (err) {
    console.warn('[mapsApi] searchPlaces error:', err);
    return [];
  }
}

export interface PlaceDetails {
  name: string;
  address: string;
  location: LatLng;
}

export async function getPlaceDetails(
  placeId: string,
  sessionToken?: string
): Promise<PlaceDetails | null> {
  const params = new URLSearchParams({
    place_id: placeId,
    fields: 'name,formatted_address,geometry',
    key: GOOGLE_MAPS_API_KEY,
    ...(sessionToken ? { sessiontoken: sessionToken } : {}),
  });

  try {
    const res = await fetch(`${PLACE_DETAILS_URL}?${params}`);
    const data = await res.json();

    if (data.status !== 'OK') return null;

    const r = data.result;
    return {
      name: r.name,
      address: r.formatted_address,
      location: {
        latitude: r.geometry.location.lat,
        longitude: r.geometry.location.lng,
      },
    };
  } catch (err) {
    console.warn('[mapsApi] getPlaceDetails error:', err);
    return null;
  }
}
