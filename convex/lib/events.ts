import type { MutationCtx } from "../_generated/server";
import type { Id, Doc } from "../_generated/dataModel";
import { internal } from "../_generated/api";
export async function enqueue(
  ctx: MutationCtx,
  loan: Doc<"loans">,
  kind: "request" | "status" | "reminder",
  key: string,
  delay = 0,
  recipient?: string,
) {
  const old = await ctx.db
    .query("events")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
  if (old) return old._id;
  const id = await ctx.db.insert("events", {
    loanId: loan._id,
    key,
    kind,
    recipient: recipient ?? (kind === "request" ? loan.owner : loan.borrower),
    status: loan.status,
    state: "pending",
    attempts: 0,
    nextAt: Date.now() + delay,
  });
  await ctx.scheduler.runAfter(delay, internal.automation.dispatch, {
    eventId: id,
  });
  return id;
}
export async function emitStatus(
  ctx: MutationCtx,
  loanId: Id<"loans">,
  actor?: string,
) {
  const loan = await ctx.db.get(loanId);
  if (loan) {
    const recipient =
      loan.status === "cancelled" ||
      (loan.status === "returned" && actor === loan.borrower)
        ? loan.owner
        : loan.borrower;
    await enqueue(
      ctx,
      loan,
      "status",
      `${loanId}:${loan.status}`,
      0,
      recipient,
    );
  }
}
