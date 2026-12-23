// Next.js config. Fixed security headers here; the page CSP carries a nonce, so proxy.ts sets it. The API sets its own.
import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";
// Browser calls go to this origin and are proxied to apps/api, so cookies stay first-party (specs/08 §10).
const apiOrigin = process.env.MAPLE_API_ORIGIN ?? "http://127.0.0.1:4000";

export const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ["@maple/ui", "@maple/i18n", "@maple/contracts"],
  // Take only what a page uses: without this, customer pages also download the restaurant board and its drag-and-drop (07 §6).
  experimental: { optimizePackageImports: ["@maple/ui", "@hugeicons/core-free-icons", "radix-ui"] },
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
