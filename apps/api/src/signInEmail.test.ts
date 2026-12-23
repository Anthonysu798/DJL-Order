import { describe, expect, it } from "vitest";
import { codeSender } from "./signInEmail.ts";

const capture = (channels = ["EMAIL", "SMS"]) => {
  const sent: Array<{ channel: string; to: string; subject: string | null; body: string; idempotencyKey: string }> = [];
  let n = 0;
  return { sent, sender: codeSender({ supports: (c) => channels.includes(c), send: async (m) => { sent.push(m); } }, () => `k${++n}`) };
};

describe("sign-in code email (M8)", () => {
  it("is written in the requester's language with the code in it", async () => {
    const { sent, sender } = capture();
    await sender.sendSignInCode({ to: "a@b.test", code: "123456", locale: "zh-Hant" });
    expect(sent[0]?.subject).toBe("您的 DJL Order 登入驗證碼");
    expect(sent[0]?.body).toContain("123456");
  });

  it("an unknown or hostile locale value falls back to English", async () => {
    const { sent, sender } = capture();
    await sender.sendSignInCode({ to: "a@b.test", code: "654321", locale: "__proto__" });
    await sender.sendSignInCode({ to: "a@b.test", code: "654321", locale: "de-DE" });
    expect(sent.map((m) => m.subject)).toEqual(["Your DJL Order sign-in code", "Your DJL Order sign-in code"]);
  });

  it("08 §3: the store phone code goes by text; without a text provider it says so instead of pretending", async () => {
    const { sent, sender } = capture();
    await sender.sendStorePhoneCode({ to: "+14165550100", code: "111222", locale: "fr-CA", challengeId: "c1" });
    expect(sent).toEqual([expect.objectContaining({ channel: "SMS", to: "+14165550100", idempotencyKey: "store-phone:c1" })]);
    expect(sent[0]?.body).toMatch(/^DJL Order : 111222 /);
    await expect(capture(["EMAIL"]).sender.sendStorePhoneCode({ to: "+14165550100", code: "1", locale: "en-CA", challengeId: "c2" }))
      .rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
  });
});
