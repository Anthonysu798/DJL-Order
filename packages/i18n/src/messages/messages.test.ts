// Server message maps, pseudo-locale, and the browser entry staying catalog-free (M8 A1).
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createTranslator, PSEUDO_OPEN } from "../translate/index.ts";
import { getTranslator, messagesFor, messagesForNamespaces } from "./index.ts";

describe("messagesFor", () => {
  it("a sentence ending in a time has one full stop", () => {
    const t = createTranslator<string>({ until: "Paused until {time}. Resume?" }, "en-CA");
    expect(t("until", { time: "9:54 p.m." })).toBe("Paused until 9:54 p.m. Resume?");
    expect(t("until", { time: "9 h 54" })).toBe("Paused until 9 h 54. Resume?");
  });
  it("is cached, frozen and has English underneath", () => {
    const zh = messagesFor("zh-Hant");
    expect(messagesFor("zh-Hant")).toBe(zh);
    expect(Object.isFrozen(zh)).toBe(true);
    expect(Object.keys(zh).length).toBe(Object.keys(messagesFor("en-CA")).length);
    expect(getTranslator("zh-Hant")("common.actions.save")).not.toBe(getTranslator("en-CA")("common.actions.save"));
  });

  it("falls back to English for a key a drafted catalog lacks, and to the key when no one has it", () => {
    const partial = { ...messagesFor("en-CA"), "common.actions.save": "Enregistrer" };
    delete (partial as Record<string, string>)["common.actions.cancel"];
    const t = createTranslator<string>(partial, "fr-CA");
    expect(t("common.actions.save")).toBe("Enregistrer");
    expect(t("common.actions.cancel")).toBe("common.actions.cancel");
    expect(getTranslator("en-CA")("nope.missing" as never)).toBe("nope.missing");
    expect(getTranslator("en-CA")("__proto__" as never)).toBe("__proto__");
  });

  it("namespaced maps only carry the requested namespaces", () => {
    const m = messagesForNamespaces("fr-CA", ["checkout", "common"]);
    expect(Object.keys(m).every((k) => k.startsWith("checkout.") || k.startsWith("common."))).toBe(true);
    expect(Object.keys(m).length).toBeLessThan(Object.keys(messagesFor("fr-CA")).length / 2);
  });

  it("pseudo-locale accents and lengthens literal text but not values", () => {
    const t = getTranslator("en-CA", { pseudo: true });
    const out = t("checkout.address.eta", { min: 31, max: 41 });
    expect(out.startsWith(PSEUDO_OPEN)).toBe(true);
    expect(out).toMatch(/31–41/);
    expect(out).not.toMatch(/Arrives/);
    expect(out.length).toBeGreaterThan(getTranslator("en-CA")("checkout.address.eta", { min: 31, max: 41 }).length);
  });
});

describe("browser entry", () => {
  it("never imports catalogs (only type imports reach messages/)", () => {
    const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
    const seen = new Set<string>();
    const visit = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/^\s*(import|export)\s+(type\s+)?[^'"]*?from\s+["'](\.[^"']+)["']/gm)) {
        if (m[2]) continue; // type-only: erased
        const target = join(dirname(file), m[3] ?? "");
        expect(target, `${file} imports ${m[3]}`).not.toMatch(/messages[/\\]/);
        visit(target);
      }
    };
    visit(join(root, "index.ts"));
    expect(seen.size).toBeGreaterThan(5);
  });
});
