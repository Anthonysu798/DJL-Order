// Group orders (03 CART-015). Two sides that never mix: the organizer proves the cart as everywhere else (session or
// X-Cart-Token); a friend exchanges the link's key once for an httpOnly cookie that works for this group's paths only and
// opens neither the cart, the checkout nor the order. A wrong key, a closed group and a removed person all read 404.
import { createHash } from "node:crypto";
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  AppError, CartGroupState, ChangeGroupLinesBody, GroupDoneBody, GroupInvitation, HostedGroup, HostedGroupWithLink, JoinedGroup, JoinGroupBody, LookAtGroupBody,
  ResetGroupLinkBody, StartGroupBody, UpdateGroupBody,
} from "@maple/contracts";
import {
  cartActor, changeGroupLines, getCartGroup, getJoinedGroup, groupKeySubject, hitSharedLimit, joinGroup, lookAtGroup, removeGroupMember, resetGroupLink,
  setGroupDone, startGroup, updateGroup, type FriendProof, type GroupDeps, type SharedLimit,
} from "@maple/core";
import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { visitorOf } from "../http/clientIp.ts";
import { customerId, type ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { CART_TOKEN_HEADER, idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
type Ctx = Context<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["group orders"];
const params = z.object({ id: z.uuid() });
const personParams = z.object({ id: z.uuid(), member_id: z.uuid() });

const FRIEND_COOKIE_S = 24 * 60 * 60; // the friend's page ends a day after the start (domain/group GROUP_READ_MS)
const cookieName = (cartId: string) => `maple_grp_${cartId.replaceAll("-", "").toLowerCase()}`;

/** Keys tried from one address, and uses of one key: a whole office may join from one address, a script may not. */
const KEYS_PER_ADDRESS: SharedLimit = { name: "group.key.ip", max: 60, windowMs: 600_000 };
const USES_PER_KEY: SharedLimit = { name: "group.key", max: 120, windowMs: 600_000 };
/** Requests with a cookie that opens nothing. */
const MISSES_PER_ADDRESS: SharedLimit = { name: "group.miss.ip", max: 120, windowMs: 600_000 };
const CHANGES_PER_FRIEND: SharedLimit = { name: "group.write", max: 60, windowMs: 60_000 };
const HOST_CHANGES: SharedLimit = { name: "group.host", max: 30, windowMs: 60_000 };

const hashed = (text: string) => createHash("sha256").update(`maple-group|${text}`).digest("hex").slice(0, 32); // counters hold no address and no token

export function groupCartRoutes(app: App, services: ApiServices, origins: readonly string[], trustedIpHeader: string | null): void {
  const guard = async (limit: SharedLimit, subject: string | null): Promise<void> => {
    const retry = subject === null ? null : await hitSharedLimit({ pool: services.pool }, limit, subject);
    if (retry !== null) throw new AppError("RATE_LIMITED", "Too many tries. Wait a moment, then try again.", { retry_after_s: retry });
  };
  const addressOf = (c: Ctx) => { const from = visitorOf(c, trustedIpHeader); return from === null ? null : hashed(from); };
  hostRoutes(app, services, guard);
  friendRoutes(app, services, origins, { guard, addressOf });
}

type Guard = (limit: SharedLimit, subject: string | null) => Promise<void>;

function hostRoutes(app: App, services: ApiServices, guard: Guard): void {
  const deps = services.commerce;
  const actorFor = async (c: Ctx, id: string, changes: boolean) => {
    const actor = await cartActor(deps, id, { userId: customerId(c), cartToken: c.req.header(CART_TOKEN_HEADER) });
    if (changes) { idempotencyKey(c); await guard(HOST_CHANGES, `cart:${id}`); }
    c.header("Cache-Control", "no-store");
    return actor;
  };
  /** Without the system login nobody could open the link (systemLogin.ts), so none is made. */
  const forFriends = () => { if (!services.groupPool) throw new AppError("ORDERING_PAUSED", "Group orders are paused right now"); };
  const hosted = { 200: { description: "The group as it is now", ...json(HostedGroup) } };

  app.openapi(createRoute({ method: "get", path: "/v1/carts/{id}/group", tags, request: { params }, responses: { 200: { description: "This cart's group, and whether it can have one", ...json(CartGroupState) } } }),
    async (c) => { const { id } = c.req.valid("param"); const state = await getCartGroup(deps, await actorFor(c, id, false), id); return c.json({ ...state, offered: state.offered && services.groupPool !== null }, 200); });
  app.openapi(createRoute({ method: "post", path: "/v1/carts/{id}/group", tags, request: { params, body: json(StartGroupBody) },
    responses: { 200: { description: "The group; join_url only when this call started it", ...json(HostedGroupWithLink) } } }),
  async (c) => { const { id } = c.req.valid("param"); const actor = await actorFor(c, id, true); forFriends(); return c.json(await startGroup(deps, actor, id, c.req.valid("json")), 200); });
  app.openapi(createRoute({ method: "patch", path: "/v1/carts/{id}/group", tags, request: { params, body: json(UpdateGroupBody) }, responses: hosted }),
    async (c) => { const { id } = c.req.valid("param"); return c.json(await updateGroup(deps, await actorFor(c, id, true), id, c.req.valid("json")), 200); });
  app.openapi(createRoute({ method: "post", path: "/v1/carts/{id}/group/link", tags, request: { params, body: json(ResetGroupLinkBody) },
    responses: { 200: { description: "A new link; the old one and everybody not kept stop working", ...json(HostedGroupWithLink) } } }),
  async (c) => { const { id } = c.req.valid("param"); const actor = await actorFor(c, id, true); forFriends(); return c.json(await resetGroupLink(deps, actor, id, c.req.valid("json")), 200); });
  app.openapi(createRoute({ method: "delete", path: "/v1/carts/{id}/group/people/{member_id}", tags, request: { params: personParams }, responses: hosted }),
    async (c) => { const { id, member_id } = c.req.valid("param"); return c.json(await removeGroupMember(deps, await actorFor(c, id, true), id, member_id), 200); });
}

function friendRoutes(app: App, services: ApiServices, origins: readonly string[], limits: { readonly guard: Guard; readonly addressOf: (c: Ctx) => string | null }): void {
  const { guard, addressOf } = limits;
  const deps = (): GroupDeps => {
    if (!services.groupPool) throw new AppError("ORDERING_PAUSED", "Group orders are paused right now"); // no system login configured: fail closed
    return { pool: services.groupPool, clock: services.clock, tokenPepper: services.commerce.tokenPepper };
  };
  app.use("/v1/groups/*", async (c, next) => {
    if (c.req.method !== "GET" && c.req.method !== "HEAD" && !origins.includes(c.req.header("origin") ?? "")) throw new AppError("CSRF_FAILED", "Refresh the page and try again.");
    await next();
    c.header("Cache-Control", "no-store");
    c.header("Referrer-Policy", "no-referrer");
  });
  const tryKey = async (c: Ctx, key: string) => { await guard(KEYS_PER_ADDRESS, addressOf(c)); await guard(USES_PER_KEY, groupKeySubject(services.commerce, key)); };
  /** Runs as the friend this browser is; a cookie that opens nothing counts against the address. */
  const asFriend = async <T>(c: Ctx, cartId: string, run: (proof: FriendProof) => Promise<T>): Promise<T> => {
    try {
      return await run({ cartId, token: getCookie(c, cookieName(cartId)) });
    } catch (error) {
      if (error instanceof AppError && error.code === "NOT_FOUND") await guard(MISSES_PER_ADDRESS, addressOf(c));
      throw error;
    }
  };
  const changing = async (c: Ctx, cartId: string) => { idempotencyKey(c); await guard(CHANGES_PER_FRIEND, hashed(getCookie(c, cookieName(cartId)) ?? "none")); };
  const joined = { 200: { description: "The group as this friend sees it", ...json(JoinedGroup) } };

  app.openapi(createRoute({ method: "post", path: "/v1/groups/{id}/look", tags, request: { params, body: json(LookAtGroupBody) },
    responses: { 200: { description: "Who invites to what, before joining", ...json(GroupInvitation) } } }),
  async (c) => {
    const { key } = c.req.valid("json");
    await tryKey(c, key);
    return c.json(await lookAtGroup(deps(), c.req.valid("param").id, key), 200);
  });
  app.openapi(createRoute({ method: "post", path: "/v1/groups/{id}/join", tags, request: { params, body: json(JoinGroupBody) }, responses: joined }), async (c) => {
    idempotencyKey(c);
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    await tryKey(c, body.key);
    const { token, group } = await joinGroup(deps(), id, body, getCookie(c, cookieName(id)));
    setCookie(c, cookieName(id), token, { path: `/v1/groups/${id}`, httpOnly: true, secure: services.secureCookies, sameSite: "Lax", maxAge: FRIEND_COOKIE_S });
    return c.json(group, 200);
  });
  app.openapi(createRoute({ method: "get", path: "/v1/groups/{id}", tags, request: { params }, responses: joined }),
    async (c) => c.json(await asFriend(c, c.req.valid("param").id, (proof) => getJoinedGroup(deps(), proof)), 200));
  app.openapi(createRoute({ method: "patch", path: "/v1/groups/{id}/lines", tags, request: { params, body: json(ChangeGroupLinesBody) }, responses: joined }), async (c) => {
    const { id } = c.req.valid("param");
    await changing(c, id);
    return c.json(await asFriend(c, id, (proof) => changeGroupLines(deps(), proof, c.req.valid("json").operations, idempotencyKey(c))), 200);
  });
  app.openapi(createRoute({ method: "put", path: "/v1/groups/{id}/done", tags, request: { params, body: json(GroupDoneBody) }, responses: joined }), async (c) => {
    const { id } = c.req.valid("param");
    await changing(c, id);
    return c.json(await asFriend(c, id, (proof) => setGroupDone(deps(), proof, c.req.valid("json").done)), 200);
  });
}
