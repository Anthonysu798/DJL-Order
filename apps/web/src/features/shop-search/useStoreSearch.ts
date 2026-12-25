// Runs the search for a place and filters. An answer that arrives after a newer question is dropped.
"use client";
import type { SearchResult, SearchStoresRequest, SearchStoresResponse } from "@maple/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import type { Place } from "../shop-place/index.ts";
import type { Filters } from "./filters.ts";

export type SearchState =
  | { readonly kind: "loading" }
  | { readonly kind: "error" }
  | { readonly kind: "unknown-place" }
  | { readonly kind: "ready"; readonly near: string; readonly results: readonly SearchResult[]; readonly cursor: string | null; readonly empty: SearchStoresResponse["empty_reason"];
      /** When nothing matched: the nearest places that can take an order now (may be empty). */
      readonly nearby: readonly SearchResult[] };

const PAGE = 10;

function request(place: Place, f: Filters, cursor?: string): Partial<SearchStoresRequest> {
  return {
    location: place.location, fulfillment: f.mode, page_size: PAGE,
    ...(f.query ? { query: f.query } : {}), ...(f.maxPrice ? { max_price_level: f.maxPrice } : {}),
    ...(f.diets.length > 0 ? { dietary: [...f.diets] } : {}), ...(f.sort ? { sort: f.sort } : {}), ...(cursor ? { cursor } : {}),
  };
}

export function useStoreSearch(place: Place | null, filters: Filters) {
  const [state, setState] = useState<SearchState>({ kind: "loading" });
  const [more, setMore] = useState(false);
  const round = useRef(0);
  const asked = JSON.stringify(place ? request(place, filters) : null);

  const run = useCallback(async () => {
    if (asked === "null") return;
    const mine = ++round.current;
    setState({ kind: "loading" });
    try {
      const r = await apiCall<SearchStoresResponse>("POST", "/v1/search/stores", JSON.parse(asked));
      if (mine === round.current) setState({ kind: "ready", near: r.location_resolved.label, results: r.results, cursor: r.next_cursor ?? null, empty: r.empty_reason, nearby: r.nearby_open ?? [] });
    } catch (e) {
      if (mine === round.current) setState({ kind: e instanceof ApiFailure && e.code === "LOCATION_NOT_FOUND" ? "unknown-place" : "error" });
    }
  }, [asked]);
  useEffect(() => { void run(); }, [run]);

  const showMore = async () => {
    if (!place || state.kind !== "ready" || !state.cursor || more) return;
    const mine = round.current;
    setMore(true);
    try {
      const r = await apiCall<SearchStoresResponse>("POST", "/v1/search/stores", request(place, filters, state.cursor));
      if (mine !== round.current) return;
      const seen = new Set(state.results.map((s) => s.store_id));
      setState({ ...state, results: [...state.results, ...r.results.filter((s) => !seen.has(s.store_id))], cursor: r.next_cursor ?? null });
    } catch {
      if (mine === round.current) await run(); // the cursor expired: start over
    } finally {
      setMore(false);
    }
  };
  return { state, retry: run, showMore, loadingMore: more };
}
