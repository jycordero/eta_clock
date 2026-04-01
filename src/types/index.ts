export type TravelMode = 'driving' | 'transit' | 'walking';

export type AlarmTriggerType = 'eta' | 'distance' | 'transit_stops';

export interface AlarmTrigger {
  type: AlarmTriggerType;
  /** minutes for ETA, km for distance, stop count for transit_stops */
  threshold: number;
}

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface Place {
  placeId: string;
  name: string;
  address: string;
  location: LatLng;
}

export type AlarmStatus = 'inactive' | 'active' | 'triggered' | 'dismissed';

export interface Alarm {
  id: string;
  label: string;
  destination: Place;
  travelMode: TravelMode;
  trigger: AlarmTrigger;
  status: AlarmStatus;
  createdAt: number;
  triggeredAt?: number;
}

export interface RouteInfo {
  durationMinutes: number;
  distanceKm: number;
  remainingStops?: number;
  polyline?: string;
}
