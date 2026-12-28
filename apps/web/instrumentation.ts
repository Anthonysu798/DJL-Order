// Next.js calls this for every error of the website's server (nextjs.org/docs/app/api-reference/file-conventions/instrumentation).
import type { Instrumentation } from "next";

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME === "edge") return; // our pages and proxy.ts run on Node; the log writes there
  const { reportPageError } = await import("./src/features/server-errors/index.ts");
  reportPageError(error, request, context);
};
