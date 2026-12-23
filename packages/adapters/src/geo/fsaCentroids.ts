// Approximate centroids for the areas the seed and pilot use (two decimals, so never a street-level point).
// The mock geocoder serves these locally; Google Geocoding replaces it when MAPS keys exist (specs/13).
export interface Area { readonly label: string; readonly lat: number; readonly lng: number }

export const FSA_CENTROIDS: Readonly<Record<string, Area>> = {
  M5V: { label: "King West, Toronto", lat: 43.64, lng: -79.4 },
  M5T: { label: "Kensington–Chinatown, Toronto", lat: 43.65, lng: -79.4 },
  M5S: { label: "The Annex, Toronto", lat: 43.66, lng: -79.4 },
  M5J: { label: "Harbourfront, Toronto", lat: 43.64, lng: -79.38 },
  M5E: { label: "St. Lawrence, Toronto", lat: 43.65, lng: -79.37 },
  M5H: { label: "Financial District, Toronto", lat: 43.65, lng: -79.38 },
  M6J: { label: "Queen West, Toronto", lat: 43.65, lng: -79.42 },
  M4Y: { label: "Church–Wellesley, Toronto", lat: 43.67, lng: -79.38 },
  L3R: { label: "Markham", lat: 43.86, lng: -79.34 },
  H2W: { label: "Plateau-Mont-Royal, Montréal", lat: 45.52, lng: -73.58 },
  H3B: { label: "Downtown Montréal", lat: 45.5, lng: -73.57 },
  V6B: { label: "Downtown Vancouver", lat: 49.28, lng: -123.12 },
};

/** Place names (lower-case, accents stripped) → an area. Intersections and street addresses are not accepted. */
export const PLACE_NAMES: Readonly<Record<string, Area>> = {
  toronto: { label: "Downtown Toronto", lat: 43.65, lng: -79.38 },
  "downtown toronto": { label: "Downtown Toronto", lat: 43.65, lng: -79.38 },
  "kensington market": { label: "Kensington Market, Toronto", lat: 43.65, lng: -79.4 },
  chinatown: { label: "Chinatown, Toronto", lat: 43.65, lng: -79.4 },
  "king west": { label: "King West, Toronto", lat: 43.64, lng: -79.4 },
  "queen west": { label: "Queen West, Toronto", lat: 43.65, lng: -79.42 },
  "the annex": { label: "The Annex, Toronto", lat: 43.66, lng: -79.4 },
  markham: { label: "Markham", lat: 43.86, lng: -79.34 },
  montreal: { label: "Montréal", lat: 45.5, lng: -73.57 },
  plateau: { label: "Plateau-Mont-Royal, Montréal", lat: 45.52, lng: -73.58 },
  vancouver: { label: "Vancouver", lat: 49.28, lng: -123.12 },
};
