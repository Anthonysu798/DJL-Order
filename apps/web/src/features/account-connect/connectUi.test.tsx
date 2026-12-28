import { I18nProvider } from "@maple/i18n";
import { messagesForNamespaces } from "@maple/i18n/server";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CUSTOMER_NAMESPACES } from "../preferences/index.ts";
import { safeNext } from "../customer-sign-in/index.ts";
import { ApiFailure } from "../api/index.ts";
import { ConnectAssistant, externalIdOf, problemOf } from "./index.ts";

const show = (attempt: string | null) => renderToStaticMarkup(<I18nProvider locale="en-CA" messages={messagesForNamespaces("en-CA", CUSTOMER_NAMESPACES)}><ConnectAssistant attempt={attempt} email="m•••@example.test" /></I18nProvider>).replace(/&#x27;/g, "'");

it("says which account, what the assistant may do, and warns about links from others, before one button", () => {
  const out = show("ext_auth_01HXYZ");
  for (const words of ["You are signed in as m•••@example.test.", "Build carts and prepare orders for you", "every payment still needs your tap", "Only continue if you started this", ">Connect</button>"]) expect(out).toContain(words.replace(/'/g, "'"));
  expect(out).not.toMatch(/connect\.[a-z]/);
});

it("without a usable attempt there is nothing to press", () => {
  expect(show(null)).toContain("Start again in your assistant.");
  expect(show(null)).not.toContain("<button");
  for (const bad of [undefined, "", "short", "a/b/c/d/e/f", "x".repeat(200), ["ext_auth_1", "ext_auth_2"]]) expect(externalIdOf(bad), String(bad)).toBeNull();
});

it("signing in first leads straight back here", () => {
  const here = "/account/connect?external_auth_id=ext_auth_01HXYZ";
  expect(safeNext(here)).toBe(here);
});

it("an old sign-in is asked for again, an attempt that is over isn't, and anything else can be tried again", () => {
  expect(problemOf(new ApiFailure(403, "STEP_UP_REQUIRED", "x"))).toBe("again");
  expect(problemOf(new ApiFailure(409, "INVALID_TRANSITION", "x", { reason: "EXPIRED" }))).toBe("over");
  expect(problemOf(new ApiFailure(503, "PROVIDER_UNAVAILABLE", "x"))).toBe("failed");
  expect(problemOf(new Error("offline"))).toBe("failed");
});
