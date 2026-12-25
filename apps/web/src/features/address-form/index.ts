// Public surface of the address-form feature: the one street-address form (checkout, address book), its rules, and the
// pieces of the saved-addresses page that need no account call (the list row, the label chips, the page frame).
export { AddressFields } from "./AddressFields.tsx";
export { draftFrom, emptyAddress, PROVINCES, validateAddress, type AddressDraft } from "./addressForm.ts";
export { areaLine, choiceFrom, firstFreeKind, labelKind, labelToSave, type LabelChoice, type LabelKind } from "./addressLabel.ts";
export { AddAddressLink, ADDRESSES_HREF, AddressesSection, AddressesSkeleton, NEW_ADDRESS_HREF, NoAddresses } from "./AddressesSection.tsx";
export { LabelPicker } from "./LabelPicker.tsx";
export { addressName, SavedAddressRow } from "./SavedAddressRow.tsx";
export { useSavedAddresses } from "./useSavedAddresses.ts";
export { useAddressForm, type AddressFormState } from "./useAddressForm.ts";
