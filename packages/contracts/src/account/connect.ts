// POST /v1/me/connect (06 §11): the attempt an assistant started, and where the signed-in person goes on.
import { z } from "zod";

export const ConnectBody = z.strictObject({ external_auth_id: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/) });
export type ConnectBody = z.infer<typeof ConnectBody>;
export const ConnectResult = z.strictObject({ redirect_url: z.url({ protocol: /^https$/ }).max(4000) });
export type ConnectResult = z.infer<typeof ConnectResult>;
