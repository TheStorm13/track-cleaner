import type { TrackPoint } from "./model";

export const EARTH_RADIUS_METRES = 6_371_000;

export interface GeographicPoint {
  readonly latitude: number;
  readonly longitude: number;
}

function radians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function haversineDistanceMetres(
  first: GeographicPoint,
  second: GeographicPoint,
): number {
  const latitude1 = radians(first.latitude);
  const latitude2 = radians(second.latitude);
  const latitudeDelta = latitude2 - latitude1;
  const longitudeDelta = radians(second.longitude - first.longitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(latitude1) * Math.cos(latitude2) * Math.sin(longitudeDelta / 2) ** 2;
  return EARTH_RADIUS_METRES * 2 * Math.asin(Math.sqrt(haversine));
}

export function trackPointDistanceMetres(first: TrackPoint, second: TrackPoint): number {
  return haversineDistanceMetres(first, second);
}
