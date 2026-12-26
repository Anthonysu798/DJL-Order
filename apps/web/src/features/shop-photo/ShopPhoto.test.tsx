// A photo address is data from a restaurant (AGENTS §5): only plain https on our photo hosts is drawn, through /_next/image.
import { menuImagePath, photoHostsFrom } from "@maple/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { shopPhotoSrc } from "./index.ts";

const HOSTS = ["img.example.ca"];
const GOOD = "https://img.example.ca/stores/pho/cover.jpg";

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

/** The feature as a build with this NEXT_PUBLIC_PHOTO_HOSTS would have it. */
async function builtWith(hosts: string) {
  vi.stubEnv("NEXT_PUBLIC_PHOTO_HOSTS", hosts);
  vi.resetModules();
  return import("./index.ts");
}

describe("shopPhotoSrc: the allowed-host check", () => {
  it("passes https on an allowed host", () => {
    expect(shopPhotoSrc(GOOD, HOSTS)).toBe(GOOD);
  });

  it("is null for no photo", () => {
    for (const none of [null, undefined, "", " "]) expect(shopPhotoSrc(none, HOSTS)).toBeNull();
  });

  it("is null for any other host, scheme or shape", () => {
    for (const bad of [
      "https://evil.example/cover.jpg", "https://img.example.ca.evil.example/cover.jpg", "https://img.example.ca@evil.example/cover.jpg",
      "https://sub.img.example.ca/cover.jpg", "http://img.example.ca/cover.jpg", "//img.example.ca/cover.jpg", "/shop/cover.jpg",
      "https://img.example.ca:8443/cover.jpg", "https://img.example.ca/cover.jpg?w=9999", "javascript:alert(1)", "data:image/svg+xml,<svg/>",
    ]) expect(shopPhotoSrc(bad, HOSTS), bad).toBeNull();
  });

  it("allows nothing when no host is set, which is how a build without NEXT_PUBLIC_PHOTO_HOSTS behaves", async () => {
    expect(shopPhotoSrc(GOOD, [])).toBeNull();
    const built = await builtWith("");
    expect(built.shopPhotoSrc(GOOD)).toBeNull();
    expect(renderToStaticMarkup(<built.ShopPhoto src={GOOD} alt="" width={640} height={360} />)).toBe("");
  });
});

describe("ShopPhoto", () => {
  it("draws an allowed photo through the optimizer on our own origin, never from the photo host directly", async () => {
    const { ShopPhoto } = await builtWith("img.example.ca");
    const html = renderToStaticMarkup(<ShopPhoto src={GOOD} alt="Pho Linh" width={640} height={360} sizes="(max-width: 640px) 100vw, 640px" className="cover" />);
    expect(html).toContain(`/_next/image?url=${encodeURIComponent(GOOD)}`);
    expect(html).not.toMatch(/(src|srcSet)="https:/i);
    expect(html).toContain('alt="Pho Linh"');
    expect(html).toContain('class="cover"');
    expect(html).toContain('loading="lazy"');
  });

  it("CAT-016: draws a dish photo uploaded to us, also when no photo host is set", async () => {
    const own = menuImagePath("a".repeat(64));
    const { ShopPhoto } = await builtWith("");
    expect(renderToStaticMarkup(<ShopPhoto src={own} alt="" width={112} height={112} />)).toContain(`/_next/image?url=${encodeURIComponent(own)}`);
  });

  it("priority loads the photo at once", async () => {
    const { ShopPhoto } = await builtWith("img.example.ca");
    const html = renderToStaticMarkup(<ShopPhoto src={GOOD} alt="" width={640} height={360} priority />);
    expect(html).toContain('loading="eager"');
    expect(html).toMatch(/fetchpriority="high"/i);
  });

  it("renders nothing for no photo or a photo anywhere else, so the caller's fallback shows", async () => {
    const { ShopPhoto } = await builtWith("img.example.ca");
    for (const src of [null, undefined, "", "https://evil.example/cover.jpg", "http://img.example.ca/cover.jpg", "/shop/cover.jpg"]) {
      expect(renderToStaticMarkup(<ShopPhoto src={src} alt="" width={64} height={64} />), String(src)).toBe("");
    }
  });
});

describe("next.config.ts images", () => {
  it("lets the optimizer fetch from exactly the hosts ShopPhoto allows: https, no port, no query, no redirect", async () => {
    const setting = " img.example.ca, IMG.staging.example.ca ,*.example.ca,https://x.example.ca,127.0.0.1,localhost,img.example.ca:8443";
    vi.stubEnv("NEXT_PUBLIC_PHOTO_HOSTS", setting);
    vi.resetModules();
    const { nextConfig } = await import("../../../next.config.ts");
    expect(nextConfig.images?.remotePatterns).toEqual(photoHostsFrom(setting).map((hostname) => ({ protocol: "https", hostname, port: "", pathname: "/**", search: "" })));
    expect(photoHostsFrom(setting)).toEqual(["img.example.ca", "img.staging.example.ca"]);
    expect(nextConfig.images?.maximumRedirects).toBe(0);
    expect(nextConfig.images?.dangerouslyAllowSVG ?? false).toBe(false);
    expect(nextConfig.images?.dangerouslyAllowLocalIP ?? false).toBe(false);
  });

  it("allows no remote photo when the setting is missing", async () => {
    vi.stubEnv("NEXT_PUBLIC_PHOTO_HOSTS", "");
    vi.resetModules();
    const { nextConfig } = await import("../../../next.config.ts");
    expect(nextConfig.images?.remotePatterns).toEqual([]);
  });
});
