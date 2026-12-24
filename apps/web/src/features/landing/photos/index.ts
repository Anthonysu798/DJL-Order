// The page's pictures (docs/PHOTOS.md). Photos come in three widths; the plates are our own 3D drawings on a clear ground.
import type { StaticImageData } from "next/image";
import bench800 from "./bench-800.webp";
import bench1400 from "./bench-1400.webp";
import kitchen900 from "./kitchen-900.webp";
import kitchen1600 from "./kitchen-1600.webp";
import kitchen2400 from "./kitchen-2400.webp";
import plating900 from "./plating-900.webp";
import plating1800 from "./plating-1800.webp";
import bibimbap from "./bibimbap.webp";
import pizza from "./pizza.webp";
import ramen from "./ramen.webp";
import rolls from "./rolls.webp";

export interface Photo { readonly main: StaticImageData; readonly files: readonly StaticImageData[] }
export const KITCHEN: Photo = { main: kitchen1600, files: [kitchen900, kitchen1600, kitchen2400] };
export const PLATING: Photo = { main: plating1800, files: [plating900, plating1800] };
export const BENCH: Photo = { main: bench1400, files: [bench800, bench1400] };
export const PLATES = { ramen, rolls, pizza, bibimbap };
export const srcSet = (p: Photo) => p.files.map((f) => `${f.src} ${f.width}w`).join(", ");
