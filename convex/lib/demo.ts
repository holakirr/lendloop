import type { MutationCtx } from "../_generated/server";
import { identity, assert } from "./auth";
export const demoMode = () => process.env.DEMO_MODE === "true";
export async function writeIdentity(ctx: MutationCtx) {
  const user = await identity(ctx);
  if (demoMode()) {
    const minute = Math.floor(Date.now() / 60000);
    const row = await ctx.db
      .query("writeLimits")
      .withIndex("by_subject", (q) => q.eq("subject", user.subject))
      .unique();
    const count = row?.minute === minute ? row.count : 0;
    assert(
      count < 20,
      "Demo limit: please wait a minute before making more changes.",
    );
    if (row) await ctx.db.patch(row._id, { minute, count: count + 1 });
    else
      await ctx.db.insert("writeLimits", {
        subject: user.subject,
        minute,
        count: 1,
      });
  }
  return user;
}
export async function listingCapacity(ctx: MutationCtx, subject: string) {
  if (!demoMode()) return;
  assert(
    (await ctx.db.query("tools").take(60)).length < 60,
    "This public demo has reached its listing capacity.",
  );
  assert(
    (
      await ctx.db
        .query("tools")
        .withIndex("by_owner", (q) => q.eq("owner", subject))
        .collect()
    ).filter((t) => !t.deleted).length < 10,
    "Demo limit: at most 10 active listings per account.",
  );
}
export async function loanCapacity(ctx: MutationCtx) {
  if (demoMode())
    assert(
      (await ctx.db.query("loans").take(300)).length < 300,
      "This public demo has reached its request capacity.",
    );
}
