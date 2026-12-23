// Lets any page header open the ⌘K palette (search button) without prop drilling.
"use client";
import { createContext, useContext } from "react";

export const PaletteContext = createContext<() => void>(() => undefined);
export const useOpenPalette = () => useContext(PaletteContext);
