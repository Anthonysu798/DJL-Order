// list_saved_addresses (specs/06 §5.15). Labels, city and postal prefix only: no street lines reach the agent.
import { ListSavedAddressesInput, ListSavedAddressesOutput } from "@maple/contracts";
import { listSavedAddresses as coreList } from "@maple/core";
import { linkedUser } from "./actors.ts";
import { defineTool } from "./defineTool.ts";

export const listSavedAddresses = defineTool({
  name: "list_saved_addresses",
  title: "Saved addresses",
  description:
    "Use this when a connected user wants delivery to one of their saved places. Returns labels and areas only; pass " +
    "the address_id to get_fulfillment_options.",
  input: ListSavedAddressesInput,
  output: ListSavedAddressesOutput,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  access: "addresses:read",
  handler: async (_input, ctx) => {
    const user = await linkedUser(ctx);
    const addresses = await coreList(ctx.services.commerce, user.userId);
    const text = addresses.length === 0 ? "No saved addresses." : addresses.map((a) => `${a.label ?? a.postal_prefix} (${a.city})${a.is_default ? ", their default" : ""}`).join("; ");
    return { ok: true, data: { addresses }, text };
  },
});
