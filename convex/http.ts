import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { open, seal } from "./lib/signing";
import { z } from "zod";
import type { Id } from "./_generated/dataModel";
const http = httpRouter();
const id = z.object({ eventId: z.string().min(1).max(100) }).strict();
const error = z
  .object({
    executionId: z.string().min(1).max(100),
    workflow: z.string().min(1).max(100),
  })
  .strict();
for (const path of [
  "/automation/overdue",
  "/automation/complete",
  "/automation/error",
])
  http.route({
    path,
    method: "POST",
    handler: httpAction(async (ctx, req) => {
      // Read a bounded body, even if Content-Length is absent or forged.
      let data: unknown;
      try {
        const reader = req.body?.getReader();
        if (!reader) return new Response("Bad request", { status: 400 });
        let body = "";
        let size = 0;
        const decoder = new TextDecoder();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 16384) {
            await reader.cancel();
            return new Response("Too large", { status: 413 });
          }
          body += decoder.decode(value, { stream: true });
        }
        body += decoder.decode();
        data = await open(
          JSON.parse(body),
          process.env.N8N_TO_CONVEX_SECRET ?? "",
        );
      } catch {
        return new Response("Unauthorized", { status: 401 });
      }
      try {
        let result: unknown;
        if (path.endsWith("/overdue")) {
          z.object({}).strict().parse(data);
          result = await ctx.runMutation(internal.automation.overdue, {});
        } else if (path.endsWith("/complete"))
          result = await ctx.runMutation(internal.automation.complete, {
            eventId: id.parse(data).eventId as Id<"events">,
          });
        else
          result = await ctx.runMutation(
            internal.automation.error,
            error.parse(data),
          );
        return Response.json(
          await seal(result, process.env.CONVEX_TO_N8N_SECRET ?? ""),
        );
      } catch {
        return new Response("Invalid operation", { status: 400 });
      }
    }),
  });
export default http;
