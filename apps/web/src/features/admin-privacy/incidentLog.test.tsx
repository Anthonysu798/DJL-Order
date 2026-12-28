import type { IncidentRow } from "@maple/contracts";
import { I18nProvider } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { IncidentLog, stepsOf } from "./IncidentLog.tsx";

const row = (more: Partial<IncidentRow> = {}): IncidentRow => ({
  id: "01890000-0000-7000-8000-000000000001", detected_at: "2026-12-28T15:00:00.000Z", severity: "SEV2", description: "A laptop was lost.", personal_info_involved: true, harm: null,
  affected_count: 12, regulator_told_at: null, people_told_at: null, closed_at: null, keep_until: "2028-12-28T15:00:00.000Z", ...more,
});

it("offers the steps the law asks for, in order", () => {
  expect(stepsOf(row())).toEqual(["harm_yes", "harm_no", "close"]);
  expect(stepsOf(row({ harm: true }))).toEqual(["regulator_told", "people_told", "close"]);
  expect(stepsOf(row({ harm: true, regulator_told_at: "2026-12-29T15:00:00.000Z" }))).toEqual(["people_told", "close"]);
  expect(stepsOf(row({ harm: false }))).toEqual(["close"]);
  expect(stepsOf(row({ personal_info_involved: false }))).toEqual(["close"]);
  expect(stepsOf(row({ closed_at: "2026-12-30T15:00:00.000Z" }))).toEqual([]);
});

it("shows what happened, how many people and how long to keep it; a list without any says so", () => {
  const show = (incidents: IncidentRow[]) => renderToStaticMarkup(<I18nProvider locale="en-CA" messages={messagesFor("en-CA")}><IncidentLog initial={{ incidents }} /></I18nProvider>).replace(/&#x27;/g, "'");
  const out = show([row()]);
  for (const text of ["A laptop was lost.", "12 people", "Not judged yet", "Keep until Thu, Dec 28", "Serious harm is possible"]) expect(out, text).toContain(text);
  expect(show([])).toContain("No incidents");
});
