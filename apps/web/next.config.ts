// Next.js config. Fixed security headers here; the page CSP carries a nonce, so proxy.ts sets it. The API sets its own.
import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";
// Browser calls go to this origin and are proxied to apps/api, so cookies stay first-party (specs/08 §10).
if (process.env.VERCEL && !process.env.MAPLE_API_ORIGIN?.startsWith("https://")) throw new Error("Set MAPLE_API_ORIGIN to the https address of the api");
if (process.env.VERCEL && !process.env.EDGE_PROXY_SECRET) throw new Error("Set EDGE_PROXY_SECRET to the same value as the api");
const apiOrigin = process.env.MAPLE_API_ORIGIN ?? "http://127.0.0.1:4000";
// Restaurant and dish photos are drawn through the image optimizer (/_next/image, our own origin), so the page CSP needs
// no new host. It may fetch only from our own photo hosts: NEXT_PUBLIC_PHOTO_HOSTS, comma separated exact host names
// (specs/13 OPS-D05 `img.<domain>`; the api's PHOTO_HOSTS is the same list). The rule for a name is the one in
// @maple/contracts photoHostsFrom, which features/shop-photo uses; its test holds the two together. None set: no remote photo.
const PHOTO_HOST = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;
const photoHosts = [...new Set((process.env.NEXT_PUBLIC_PHOTO_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter((h) => h.length <= 253 && PHOTO_HOST.test(h)))];

export const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ["@maple/ui", "@maple/i18n", "@maple/contracts"],
  // Take only what a page uses: without this, customer pages also download the restaurant board and its drag-and-drop (07 §6).
  // A photo in a report may be 10 MB; the api decides (proxy.ts sees the calls first and would cut the body at 10).
  experimental: { optimizePackageImports: ["@maple/ui", "@hugeicons/core-free-icons", "radix-ui"], proxyClientMaxBodySize: "12mb" },
  images: {
    // Of our own files only the drawings (shop, staff console), the pictures the build made and the dish photos on published
    // menus (02 §5.1a): the one path under /v1 that is public pictures and nothing else. next.config.test.ts holds pages to it.
    localPatterns: [{ pathname: "/shop/**", search: "" }, { pathname: "/console/*.webp", search: "" }, { pathname: "/_next/static/media/**", search: "" }, { pathname: "/v1/menu-images/*.jpg", search: "" }],
    // https only, no port, no query string (photo files have fixed names), so nobody can make the optimizer fetch or keep anything else.
    remotePatterns: photoHosts.map((hostname) => ({ protocol: "https" as const, hostname, port: "", pathname: "/**", search: "" })),
    // A redirect would not be checked against remotePatterns, so none is followed.
    maximumRedirects: 0,
  },
  async rewrites() {
    return [{ source: "/v1/:path*", destination: `${apiOrigin}/v1/:path*` }];
  },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
        ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }] : []),
      ],
    }];
  },
};

export default nextConfig;
