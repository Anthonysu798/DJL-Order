// The organizer's calls (03 CART-015). Proven like every other call for the cart: the session, or the guest's cart token.
import type { CartGroupState, HostedGroup, HostedGroupWithLink, StartGroupBody, UpdateGroupBody } from "@maple/contracts";
import { apiCall } from "../api/index.ts";

export interface CartRef { readonly cartId: string; readonly token: string | null }
const auth = (c: CartRef): Record<string, string> => (c.token ? { "X-Cart-Token": c.token } : {});
const path = (c: CartRef, rest = "") => `/v1/carts/${c.cartId}/group${rest}` as const;

export const hostApi = {
  read: (c: CartRef) => apiCall<CartGroupState>("GET", path(c), undefined, auth(c)),
  start: (c: CartRef, body: StartGroupBody) => apiCall<HostedGroupWithLink>("POST", path(c), body, auth(c)),
  update: (c: CartRef, body: UpdateGroupBody) => apiCall<HostedGroup>("PATCH", path(c), body, auth(c)),
  newLink: (c: CartRef, keep: readonly string[]) => apiCall<HostedGroupWithLink>("POST", path(c, "/link"), { keep }, auth(c)),
  remove: (c: CartRef, memberId: string) => apiCall<HostedGroup>("DELETE", path(c, `/people/${memberId}`), undefined, auth(c)),
};
