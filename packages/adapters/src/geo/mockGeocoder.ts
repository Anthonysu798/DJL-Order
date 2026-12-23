// Mock geocoder: postal code → FSA centroid, place name → area centroid. Always approximate.
import { FSA_CENTROIDS, PLACE_NAMES, type Area } from "./fsaCentroids.ts";

export interface Place { readonly lat: number; readonly lng: number; readonly label: string; readonly postalPrefix: string; readonly approximate: boolean }

const fold = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
const toPlace = (a: Area, prefix: string): Place => ({ lat: a.lat, lng: a.lng, label: a.label, postalPrefix: prefix, approximate: true });

function nearestFsa(lat: number, lng: number): [string, Area] | null {
  let best: [string, Area] | null = null;
  let bestD = Infinity;
  for (const [fsa, a] of Object.entries(FSA_CENTROIDS)) {
    const d = (a.lat - lat) ** 2 + ((a.lng - lng) * Math.cos((lat * Math.PI) / 180)) ** 2;
    if (d < bestD) { bestD = d; best = [fsa, a]; }
  }
  // ~0.3° ≈ 30 km: beyond that the "nearest area" label would mislead.
  return best && bestD < 0.09 ? best : null;
}

export function mockGeocoder() {
  return {
    async resolve(input: { readonly postalCode?: string; readonly text?: string }): Promise<Place | null> {
      if (input.postalCode) {
        const fsa = input.postalCode.replace(/[\s-]/g, "").slice(0, 3).toUpperCase();
        const area = FSA_CENTROIDS[fsa];
        if (area) return toPlace(area, fsa);
      }
      if (input.text) {
        const key = fold(input.text).replace(/,? (on|ontario|qc|quebec|bc|canada)$/, "");
        const area = PLACE_NAMES[key];
        if (area) return toPlace(area, nearestFsa(area.lat, area.lng)?.[0] ?? "");
      }
      return null;
    },
    async nearestArea(point: { readonly lat: number; readonly lng: number }): Promise<Place | null> {
      const hit = nearestFsa(point.lat, point.lng);
      return hit ? toPlace(hit[1], hit[0]) : null;
    },
  };
}
