// Bundle entry: ui://maple/restaurant-list.v1.html
import { ErrorState } from "../../controls/index.ts";
import { isSearchResult } from "../../payloads/index.ts";
import { mountWidget } from "../../shell/index.ts";
import { RestaurantListView } from "./RestaurantListView.tsx";

mountWidget("restaurant-list", ({ outcome, bridge }) =>
  isSearchResult(outcome.data) ? <RestaurantListView data={outcome.data} bridge={bridge} /> : <ErrorState />);
