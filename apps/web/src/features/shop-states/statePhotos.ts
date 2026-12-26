// The picture beside each screen: the design's own food photographs, in two widths. Decorative, so they carry no words.
import boba1536 from "./photos/boba-1536.webp";
import boba900 from "./photos/boba-900.webp";
import dumplings1536 from "./photos/dumplings-1536.webp";
import dumplings900 from "./photos/dumplings-900.webp";
import pizza1536 from "./photos/pizza-1536.webp";
import pizza900 from "./photos/pizza-900.webp";
import ramen1536 from "./photos/ramen-1536.webp";
import ramen900 from "./photos/ramen-900.webp";

export type StatePhotoName = "pizza" | "dumplings" | "boba" | "ramen";
export interface StatePhoto { readonly src: string; readonly srcSet: string; readonly width: number; readonly height: number }
interface File { readonly src: string; readonly width: number; readonly height: number }

const photo = (small: File, large: File): StatePhoto => ({ src: large.src, width: large.width, height: large.height, srcSet: [small, large].map((f) => `${f.src} ${f.width}w`).join(", ") });

export const STATE_PHOTOS: Readonly<Record<StatePhotoName, StatePhoto>> = {
  pizza: photo(pizza900, pizza1536),
  dumplings: photo(dumplings900, dumplings1536),
  boba: photo(boba900, boba1536),
  ramen: photo(ramen900, ramen1536),
};
/** Beside the words the panel is as tall as the window and cut from a 3:2 picture, so its height decides the pixels needed. */
export const STATE_PHOTO_SIZES = "(min-width: 761px) max(50vw, 150vh), 100vw";
