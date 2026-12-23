// Bundle entry: ui://maple/menu.v1.html. The compact menu is structuredContent; the full tree with option groups rides
// in _meta["maple/menu"] for this widget only (keeps the model's context small).
import { ErrorState } from "../../controls/index.ts";
import { isCompactMenu, isFullMenu } from "../../payloads/index.ts";
import { mountWidget } from "../../shell/index.ts";
import { MenuView } from "./MenuView.tsx";

mountWidget("menu", ({ outcome, bridge }) => {
  if (!isCompactMenu(outcome.data)) return <ErrorState />;
  const full = outcome.meta["maple/menu"];
  return <MenuView menu={outcome.data} fullMenu={isFullMenu(full) ? full : null} bridge={bridge} />;
}, 6);
