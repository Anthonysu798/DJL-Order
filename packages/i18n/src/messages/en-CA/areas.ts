// Opening and closing places (specs/09 §3.4), read by DJL Order staff; `signUp` is read by restaurants during setup.
export const areas = {
  provinces: "Provinces and territories", didOpen: "Place opened", didClose: "Place closed", didSave: "Place saved", didTick: "Check ticked", didUntick: "Check taken back",
  figures: { open: "Provinces open", listed: "{quantity, plural, one {# only in chosen cities} other {# only in chosen cities}}", closed: "Provinces closed", stores: "Restaurants in open provinces" },
  title: "Places", lead: "Customers can order only where a place is open. Closing one hides its restaurants and stops new carts and payments. Orders already placed, refunds and help carry on.",
  closeOnly: "Your role can close places. An admin opens them.", open: "Open", closed: "Closed", listed: "Open in chosen cities",
  province: {
    AB: "Alberta", BC: "British Columbia", MB: "Manitoba", NB: "New Brunswick", NL: "Newfoundland and Labrador", NS: "Nova Scotia", NT: "Northwest Territories", NU: "Nunavut", ON: "Ontario",
    PE: "Prince Edward Island", QC: "Quebec", SK: "Saskatchewan", YT: "Yukon",
  },
  stores: "{count, plural, =0 {No restaurants} one {# restaurant} other {# restaurants}}", changed: "Changed {time} by {who}: {reason}", nobody: "DJL Order", change: "Change", details: "Details for {place}",
  checklist: "Before it opens", checkNote: "Tick a line only when the sign-off is on paper.", done: "{who}, {time}", tick: "Tick", untick: "Take back", tickTitle: "Tick this for {place}?", untickTitle: "Take this back for {place}?",
  tickEffect: "Your name and the time are saved. Write below where the sign-off is kept.", untickEffect: "The place can't open again until this is ticked.", closeFirst: "Close {place} first to take a line back.",
  check: {
    LEGAL: "A lawyer has signed off", TAX: "An accountant has signed off the tax", CITY_LICENCE: "City licences are checked", FOOD_ROLE: "Our role as a food seller there is settled",
    QC_BILLING: "Certified restaurant billing works through the POS", QC_FRENCH: "Everything is in French", QC_PRIVACY: "The privacy assessment is done",
  },
  taxUnconfirmed: "Provincial tax not confirmed. We charge only GST on meals there.",
  cities: "Cities", noCities: "No restaurants there yet, and no city with its own setting.", follows: "Follows the province", waits: "Opens when the province does", addCity: "Set another city", city: "City",
  cityTitle: "Set a city in {place}", newState: "Change to",
  choice: { OPEN_ALL: "Open, in every city", OPEN_LISTED: "Open, only in the cities I choose", CLOSED: "Closed", OPEN_ALL_NOTE: "A city can still be closed alone.", OPEN_LISTED_NOTE: "Every city stays closed until you open it by name." },
  cityChoice: { OPEN: "Open", CLOSED: "Closed" },
  partOf: "This is part of {city}. The change is for all of {city}.", missing: "Tick these first: {list}",
  impact: "This changes what customers see for {stores, plural, one {# restaurant} other {# restaurants}}, with {carts, plural, one {# open cart} other {# open carts}}.", impactNone: "No restaurant appears or disappears.", impactLoading: "Counting restaurants…", impactFailed: "We couldn't count the restaurants, so this can't be changed yet.", cityShort: "Type the city's name, at least 2 letters.",
  confirmOpen: "Open now", confirmClose: "Close now", save: "Save",
  signUp: { closed: "DJL Order isn't open in {city} yet. You can finish your setup and we keep it, but your restaurant can't go live until we open there.", waitlist: "Email me when it opens" },
} as const;
