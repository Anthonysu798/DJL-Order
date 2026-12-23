// The text a widget shows for a failed tool call (M8 A3): fixed catalog copy in the user's language, chosen by error code.
// The server's `message` is English, written for the agent, so it is never shown; an unknown code gets the generic line.
import type { AgentMessageKey } from "@maple/i18n/agent";
import type { Translate } from "@maple/i18n";
import type { WidgetError } from "./toolOutcome.ts";

const CODE = /^[A-Z][A-Z_]{1,39}$/;

export function errorText(t: Translate<AgentMessageKey>, error: WidgetError | null | undefined): string {
  if (error && CODE.test(error.code)) {
    const key = `agent.errors.${error.code}`;
    const text = t(key as AgentMessageKey);
    if (text !== key) return text;
  }
  return t("agent.widget.error");
}
