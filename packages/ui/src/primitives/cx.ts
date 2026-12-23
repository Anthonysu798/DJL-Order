import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

// shadcn/ui's class helper: joins classes and lets later Tailwind utilities win over earlier ones.
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

// Kept for existing call sites; same behaviour as cn.
export function cx(...parts: ClassValue[]): string {
  return cn(parts);
}
