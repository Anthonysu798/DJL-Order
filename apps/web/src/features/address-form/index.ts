// Public surface of the address-form feature: the one street-address form (checkout, address book) and its rules.
export { AddressFields } from "./AddressFields.tsx";
export { draftFrom, emptyAddress, PROVINCES, validateAddress, type AddressDraft } from "./addressForm.ts";
export { useSavedAddresses } from "./useSavedAddresses.ts";
export { useAddressForm, type AddressFormState } from "./useAddressForm.ts";
