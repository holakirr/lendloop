import { ConvexError } from "convex/values";
import type { QueryCtx, MutationCtx } from "../_generated/server";
export const isAdmin = (subject: string) =>
  (process.env.ADMIN_SUBJECTS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .includes(subject);
export async function identity(ctx: QueryCtx | MutationCtx) {
  const user = await ctx.auth.getUserIdentity();
  if (!user) throw new ConvexError("Sign in to continue.");
  return { subject: user.subject, admin: isAdmin(user.subject) };
}
export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new ConvexError(message);
}
