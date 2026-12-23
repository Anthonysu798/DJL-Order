// Adapts next/link to the UI kit's LinkComponent contract.
"use client";
import Link from "next/link";
import type { LinkProps } from "@maple/ui";

export function NextLink({ href, children, ...rest }: LinkProps) {
  return <Link href={href} {...rest}>{children}</Link>;
}
