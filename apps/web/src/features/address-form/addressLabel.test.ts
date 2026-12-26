import { describe, expect, it } from "vitest";
import { areaLine, choiceFrom, firstFreeKind, labelKind, labelToSave } from "./addressLabel.ts";

const word = (kind: "home" | "work") => (kind === "home" ? "Maison" : "Travail");

describe("saved address labels (Home, Work, Other over free text)", () => {
  it("reads Home and Work in any of our languages, and anything else as Other", () => {
    expect(labelKind(" HOME ")).toBe("home");
    expect(labelKind("Maison")).toBe("home");
    expect(labelKind("家")).toBe("home");
    expect(labelKind("Bureau")).toBe("work");
    expect(labelKind("公司")).toBe("work");
    expect(labelKind("Homestead")).toBe("other");
    expect(labelKind(null)).toBe("other");
  });

  it("starts a new address on the first choice the person does not have yet", () => {
    expect(firstFreeKind([])).toBe("home");
    expect(firstFreeKind([{ label: "Home" }])).toBe("work");
    expect(firstFreeKind([{ label: null }, { label: "Travail" }])).toBe("home");
    expect(firstFreeKind([{ label: "home" }, { label: "Work" }])).toBe("other");
  });

  it("opens a saved label as a choice and a name", () => {
    expect(choiceFrom("Work")).toEqual({ kind: "work", name: "" });
    expect(choiceFrom("Cottage")).toEqual({ kind: "other", name: "Cottage" });
    expect(choiceFrom(null)).toEqual({ kind: "other", name: "" });
  });

  it("saves the word in the person's language, keeps a word that did not change, and no name as null", () => {
    expect(labelToSave({ kind: "home", name: "" }, word, null)).toBe("Maison");
    expect(labelToSave({ kind: "home", name: "ignored" }, word, "Home")).toBe("Home");
    expect(labelToSave({ kind: "work", name: "" }, word, "Home")).toBe("Travail");
    expect(labelToSave({ kind: "other", name: "  Cottage " }, word, "Home")).toBe("Cottage");
    expect(labelToSave({ kind: "other", name: " " }, word, "Home")).toBeNull();
    expect(labelToSave({ kind: "other", name: "x".repeat(60) }, word, null)).toHaveLength(40);
  });

  it("shows the city and the first half of the postal code only", () => {
    expect(areaLine({ city: "Toronto", postal_code: "m5s 1a1" })).toBe("Toronto M5S");
    expect(areaLine({ city: " Laval ", postal_code: "" })).toBe("Laval");
  });
});
