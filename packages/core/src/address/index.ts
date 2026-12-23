// Public surface of the address module: placing a street address, and the customer's address book.
export { ADDRESS_BOOK_LIMIT, addToAddressBook, editAddress, listAddressBook, makeDefaultAddress, MAX_SAVED_ADDRESSES, removeFromAddressBook, saveAddress } from "./addressBook.ts";
export { cleanAddress, placeAddress, type PlacedAddress, type TypedAddress } from "./placeAddress.ts";
