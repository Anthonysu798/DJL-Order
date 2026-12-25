// Customer site, new look: the search page, the restaurant card and its filters. Words the old search page already had
// (open and closed, "Show more", the empty states, the place form) are still read from shop.search.* and shop.place.*.
// A card states only what the search answered: no ratings, no "popular", no total count.
export const find = {
  title: "Search",
  heading: { near: "Restaurants near {place}", nearYou: "Restaurants near you", queryNear: "“{query}” near {place}", queryNearYou: "“{query}” near you" },
  filters: { label: "Filters", pickup: "Offers pickup", delivery: "Offers delivery" },
  sort: { label: "Sort by", best: "Best match", nearest: "Nearest" },
  card: { minutes: "{minutes} min", range: "{low}–{high} min", pickupOnly: "Pickup only", deliveryOnly: "Delivery only", fee: "{fee} delivery" },
  note: {
    flat: "Menu prices are the restaurant's own. One flat {fee} service fee per order.",
    upTo: "Menu prices are the restaurant's own. The service fee is {fee} per order at most, and you see it before you pay.",
    none: "Menu prices are the restaurant's own.",
  },
  nearby: "Open near you",
} as const;
