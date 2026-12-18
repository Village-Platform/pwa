import { compactCoordinate } from "./coordinates";

// Map links, like Android's ui/components/Intents.kt. The web has no geo: URI: the Google Maps URL opens
// the Maps app on Android and iOS, and the website elsewhere.

const point = (lat: number, lng: number) => `${compactCoordinate(lat)},${compactCoordinate(lng)}`;

/** The place itself with a pin (Android MapMode.Place's fallback). */
export const placeUrl = (lat: number, lng: number) =>
  `https://www.google.com/maps/search/?api=1&query=${point(lat, lng)}`;

/** A route to the place from where the user is (Android MapMode.Directions). */
export const directionsUrl = (lat: number, lng: number) =>
  `https://www.google.com/maps/dir/?api=1&destination=${point(lat, lng)}`;

/** A Google Maps link to put in shared text. */
export const mapShareUrl = (lat: number, lng: number) => `https://maps.google.com/?q=${point(lat, lng)}`;
