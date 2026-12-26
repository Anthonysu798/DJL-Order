// A restaurant's cover or logo, or a dish's photo, drawn through Next's image optimizer: the browser asks our own origin
// (/_next/image), so the page CSP (img-src 'self', 10 SEC-072) stays as it is, and the optimizer fetches only from our
// photo hosts (next.config.ts images.remotePatterns) and the dish photos uploaded to us (/v1/menu-images, 02 §5.1a). A photo
// address is data from a restaurant: one that is neither is never put in the page. Docs: node_modules/next/dist/docs/app/api-reference/components/image.md
import { photoHostsFrom, publicPhotoUrl } from "@maple/contracts";
import Image from "next/image";

// Written into the bundle at build time, so it is spelled out in full here. next.config.ts reads the same name.
const HOSTS: readonly string[] = photoHostsFrom(process.env.NEXT_PUBLIC_PHOTO_HOSTS);

/** The address to draw, or null when there is none, or it is neither our own upload nor on one of our photo hosts. */
export function shopPhotoSrc(src: string | null | undefined, hosts: readonly string[] = HOSTS): string | null {
  return publicPhotoUrl(src, hosts);
}

export interface ShopPhotoProps {
  readonly src: string | null | undefined;
  /** What the photo shows; "" when the card around it already names the restaurant or dish. */
  readonly alt: string;
  /** The largest size it is drawn at, in CSS pixels. Sets the shape kept free while it loads; CSS sets the drawn size. */
  readonly width: number;
  readonly height: number;
  /** As on an img: how wide it is drawn at each breakpoint. Leave out for a fixed size, such as a logo. */
  readonly sizes?: string | undefined;
  readonly className?: string | undefined;
  /** Only the one photo at the top of a page: loaded at once and ahead of the others, not when scrolled to. */
  readonly priority?: boolean | undefined;
}

/** Renders nothing when there is no photo we may show, so the caller's own fallback stays in view. */
export function ShopPhoto({ src, alt, width, height, sizes, className, priority = false }: ShopPhotoProps) {
  const shown = shopPhotoSrc(src);
  if (!shown) return null;
  return (
    <Image src={shown} alt={alt} width={width} height={height} {...(sizes ? { sizes } : {})} {...(className ? { className } : {})}
      {...(priority ? { loading: "eager" as const, fetchPriority: "high" as const } : {})} />
  );
}
