// Customer site, new look: account settings: addresses (/account/addresses, /new, /[id]) and the street-address fields
// that checkout shares. What a saved address may show, and to whom: 06 §7. Field errors stay in checkout.address.errors.
export const places = {
  title: "Addresses",
  lead: "Saved for delivery. This list shows only the city and the first half of the postal code. You see the full address when you edit it and at checkout.",
  add: "Add address",
  close: "Close the address form",
  back: "Back to addresses",
  loading: "Loading your addresses",
  /** The name shown for an address that was saved without one. */
  other: "Other",
  empty: { title: "No saved addresses", body: "Add one and it is ready to pick the next time you order delivery." },
  label: {
    legend: "Label", home: "Home", work: "Work", other: "Other",
    name: "Name (optional)", nameHint: "For example Cottage or Parents. Your assistant can use this name.",
  },
  form: {
    street: "Street address", streetExample: "120 King St W",
    unit: "Unit (optional)", unitExample: "1804",
    city: "City", cityExample: "Toronto",
    province: "Province or territory",
    postal: "Postal code", postalExample: "M5V 2T6",
    notes: "Delivery notes", optional: "(optional)", notesExample: "Buzzer code, entrance, where to leave it",
  },
  makeDefault: { label: "Make this my default address", hint: "Chosen first at checkout." },
  saving: "Saving",
  saved: "Address saved",
  updated: "Address updated",
  savedNotDefault: "The address is saved, but we could not make it the default. Try again from the list.",
  offline: "You're offline. Reconnect, then try again. Nothing was changed.",
  remove: {
    title: "Remove this address?",
    body: "{address} will no longer be offered at checkout or to your assistant. Orders you already placed do not change.",
    keep: "Keep it",
  },
  province: {
    AB: "Alberta", BC: "British Columbia", MB: "Manitoba", NB: "New Brunswick", NL: "Newfoundland and Labrador", NS: "Nova Scotia", NT: "Northwest Territories",
    NU: "Nunavut", ON: "Ontario", PE: "Prince Edward Island", QC: "Quebec", SK: "Saskatchewan", YT: "Yukon",
  },
};
