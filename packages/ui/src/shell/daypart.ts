// Which light the dashboard stands in: the restaurant's own clock, not the viewer's (docs/DESIGN.md, "Service light").
export type Daypart = "morning" | "midday" | "evening" | "night";

export function daypartOf(ms: number, timeZone: string): Daypart {
  const hour = Number(new Intl.DateTimeFormat("en-CA", { hour: "2-digit", hourCycle: "h23", timeZone }).format(ms));
  if (hour >= 5 && hour < 11) return "morning";
  if (hour >= 11 && hour < 16) return "midday";
  return hour >= 16 && hour < 21 ? "evening" : "night";
}
