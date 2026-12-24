// GSAP comes after the page is usable, once, and only for people who welcome motion.
"use client";
export const MOTION_OK = "(prefers-reduced-motion: no-preference)";

async function load() {
  const [{ gsap }, { ScrollTrigger }, { SplitText }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger"), import("gsap/SplitText"), document.fonts.ready]);
  gsap.registerPlugin(ScrollTrigger, SplitText);
  return { gsap, ScrollTrigger, SplitText };
}
export type Motion = Awaited<ReturnType<typeof load>>;
let loading: Promise<Motion> | undefined;
export const loadGsap = (): Promise<Motion> => (loading ??= load());
