// A labelled <select> that matches the text fields of setup.
"use client";
import type { ReactNode, SelectHTMLAttributes } from "react";
import { controlClass, FieldLabel } from "./TextField.tsx";

export function SelectField({ id, label, children, className, ...select }: Omit<SelectHTMLAttributes<HTMLSelectElement>, "id"> & { readonly id: string; readonly label: ReactNode }) {
  return (
    <div className={`flex flex-col gap-1.5 ${className ?? ""}`}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <select id={id} className={controlClass()} {...select}>{children}</select>
    </div>
  );
}
