// The first people who connect a live assistant see no Pay button until its client id is on the list (06 §5.9b). Without a
// word in the log nobody could learn that id. Once per id and per server; the id names an app, never a person.
import type { ChatApp } from "@maple/core";

const MOST = 50; // ids come from registered apps, but a list that only grows is still a leak

export function reportUnlistedApps(write: (line: string) => void): (app: ChatApp, clientId: string) => void {
  const seen = new Set<string>();
  return (app, clientId) => {
    const id = clientId.replace(/[^\w.:/-]/g, "").slice(0, 200);
    if (seen.has(id) || seen.size >= MOST) return;
    seen.add(id);
    write(`saved_pay.app_not_listed: ${app} client_id=${id}`);
  };
}
