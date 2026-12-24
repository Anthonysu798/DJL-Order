// A chat keeps the tool descriptions it read when it connected and checks every later answer against them. An answer with
// one more field than the description allows then fails in chats that were already open (seen in Claude, 2026-12-23), so
// hosts are told that more fields may come. Our own check of what we send stays strict: nothing unplanned goes out.
import type * as z from "zod/v4";

type Json = Record<string, unknown>;

/** The same JSON Schema without "no other fields", at every depth. */
export function openObjects(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(openObjects);
  if (typeof schema !== "object" || schema === null) return schema;
  return Object.fromEntries(Object.entries(schema).filter(([key, value]) => !(key === "additionalProperties" && value === false)).map(([key, value]) => [key, openObjects(value)]));
}

export function hostOutput<O extends z.ZodObject>(schema: O): O {
  const std = schema["~standard"];
  const { jsonSchema } = std;
  const open = {
    ...std,
    jsonSchema: {
      input: (options: Parameters<typeof jsonSchema.input>[0]) => openObjects(jsonSchema.input(options)) as Json,
      output: (options: Parameters<typeof jsonSchema.output>[0]) => openObjects(jsonSchema.output(options)) as Json,
    },
  };
  return new Proxy(schema, { get: (target, key, receiver) => (key === "~standard" ? open : Reflect.get(target, key, receiver)) });
}
