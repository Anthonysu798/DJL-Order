// Which console requests have their answer kept under the Idempotency-Key (09 §12). The list of exceptions is short on
// purpose: a new write route is kept unless someone decides otherwise here.
import { describe, expect, it } from "vitest";
import { answerNow } from "./adminAnswerNow.ts";
import { ANSWER_NOT_KEPT, answerKept } from "./adminWriteOnce.ts";

const ID = "00000000-0000-7000-8000-00000000abcd";

describe("answerKept", () => {
  it("keeps every write, whatever the route, and no read", () => {
    for (const [method, path] of [
      ["POST", "/v1/admin/staff"], ["PUT", `/v1/admin/staff/${ID}/role`], ["POST", `/v1/admin/staff/${ID}/revoke`], ["POST", `/v1/admin/staff/${ID}/reset`],
      ["DELETE", `/v1/admin/passkeys/${ID}`], ["PUT", "/v1/admin/capabilities/orders.new"], ["PUT", "/v1/admin/areas/ON/cities"],
      ["POST", `/v1/admin/stores/${ID}/actions`], ["POST", `/v1/admin/stores/${ID}/stops`], ["POST", `/v1/admin/exceptions/${ID}/actions`],
      ["POST", `/v1/admin/orders/${ID}/refunds`], ["POST", `/v1/admin/orders/${ID}/refunds/${ID}/decision`], ["POST", `/v1/admin/orders/${ID}/cancel`],
      ["PUT", "/v1/admin/growth/terms"], ["POST", "/v1/admin/fee-policies/proposals"], ["POST", "/v1/admin/privacy-requests"], ["POST", "/v1/admin/waitlist/invite"],
      ["POST", `/v1/admin/assistant/suggestions/${ID}/apply`], ["PATCH", "/v1/admin/a-route-added-next-year"], ["POST", "/v1/admin/sessionsX"],
    ] as const) expect(answerKept(method, path), `${method} ${path}`).toBe(true);
    for (const path of ["/v1/admin/staff", "/v1/admin/audit/export", "/v1/admin/me"]) expect(answerKept("GET", path), path).toBe(false);
  });

  it("never keeps a secret, a cookie, a customer's contact or words, or the assistant's answer", () => {
    for (const [method, path] of [
      ["POST", "/v1/admin/mfa/totp"], ["POST", "/v1/admin/mfa/verify"], ["POST", "/v1/admin/mfa/passkeys/check"],
      ["DELETE", `/v1/admin/sessions/${ID}`], ["POST", "/v1/admin/sessions/revoke-others"],
      ["POST", `/v1/admin/orders/${ID}/reveal-pii`], ["POST", `/v1/admin/privacy-requests/${ID}/actions`],
      ["POST", `/v1/admin/support/cases/${ID}/messages`], ["POST", `/v1/admin/support/cases/${ID}/actions`],
      ["POST", "/v1/admin/assistant/ask"], ["POST", "/v1/admin/notices/read"], ["POST", `/v1/admin/orders/${ID}/refunds/preview`],
    ] as const) expect(answerKept(method, path), `${method} ${path}`).toBe(false);
    expect(ANSWER_NOT_KEPT).toHaveLength(8); // a longer list is a decision: log it (specs/DECISIONS-LOG.md)
  });
});

describe("answerNow", () => {
  it("answers that name people are read again on a repeat; only their status is stored", () => {
    for (const path of ["/v1/admin/staff", `/v1/admin/staff/${ID}/role`, `/v1/admin/staff/${ID}/revoke`, `/v1/admin/staff/${ID}/reset`, `/v1/admin/passkeys/${ID}`,
      "/v1/admin/areas/ON", "/v1/admin/areas/ON/cities", "/v1/admin/areas/ON/checklist", "/v1/admin/growth/terms", `/v1/admin/growth/people/${ID}/allow`, "/v1/admin/privacy-requests"]) expect(answerNow(path), path).not.toBeNull();
    for (const path of ["/v1/admin/capabilities/orders.new", "/v1/admin/fee-policies/proposals", `/v1/admin/orders/${ID}/refunds`, `/v1/admin/orders/${ID}/cancel`, `/v1/admin/stores/${ID}/actions`,
      `/v1/admin/exceptions/${ID}/actions`, "/v1/admin/waitlist/invite"]) expect(answerNow(path), path).toBeNull();
  });
});
