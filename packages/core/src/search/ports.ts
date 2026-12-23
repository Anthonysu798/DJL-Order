// Geocoding port for search (specs/06 §5.1). Implemented by adapters (mock FSA table locally; Google Geocoding later).
// Inputs are coarse: postal code or a place name. Outputs are centroids, never rooftop points.

export interface GeoPoint { readonly lat: number; readonly lng: number }

export interface ResolvedPlace extends GeoPoint {
  readonly label: string;
  /** Forward sortation area ("M5V"), or "" when unknown. */
  readonly postalPrefix: string;
  readonly approximate: boolean;
}

export interface Geocoder {
  resolve(input: { readonly postalCode?: string; readonly text?: string }): Promise<ResolvedPlace | null>;
  /** Nearest known area for a coarse point, for the "near you" label. */
  nearestArea(point: GeoPoint): Promise<ResolvedPlace | null>;
}
