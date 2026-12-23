// EC-188: the SDK checks arguments before our code runs and answers a bad call with a bare protocol error, which some
// assistants just show to the person. Hosts still get the real JSON Schema; the strict check itself happens in
// register.ts `run`, so a wrong call comes back as a normal tool error that says how to fix it. Nothing reaches a
// handler unchecked.
import type * as z from "zod/v4";

export function hostInput<I extends z.ZodObject>(schema: I): I {
  const std = schema["~standard"];
  const accepting = { ...std, validate: (value: unknown) => ({ value }) };
  return new Proxy(schema, { get: (target, key, receiver) => (key === "~standard" ? accepting : Reflect.get(target, key, receiver)) });
}
