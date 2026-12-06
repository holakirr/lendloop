import { writeIdentity, loanCapacity } from "./lib/demo";
import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { assert, identity } from "./lib/auth";
import { overlaps, validateDates, today } from "./lib/dates";
import { enqueue, emitStatus } from "./lib/events";
export const list = query({
  args: {},
  handler: async (ctx) => {
    const user = await identity(ctx);
    const loans = user.admin
      ? await ctx.db.query("loans").collect()
      : [
          ...(await ctx.db
            .query("loans")
            .withIndex("by_owner", (q) => q.eq("owner", user.subject))
            .collect()),
          ...(await ctx.db
            .query("loans")
            .withIndex("by_borrower", (q) => q.eq("borrower", user.subject))
            .collect()),
        ];
    return await Promise.all(
      loans
        .sort((a, b) => b._creationTime - a._creationTime)
        .map(async (loan) => ({
          ...loan,
          toolName: (await ctx.db.get(loan.toolId))?.name ?? "Removed tool",
          activity: (
            await ctx.db
              .query("events")
              .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
              .collect()
          )
            .map((e) => ({
              _id: e._id,
              createdAt: e._creationTime,
              kind: e.kind,
              status: e.status,
              state: e.state,
              attempts: e.attempts,
              deliveredAt: e.deliveredAt,
              error: e.error,
            }))
            .sort((a, b) => b.createdAt - a.createdAt),
        })),
    );
  },
});
export const request = mutation({
  args: { toolId: v.id("tools"), start: v.string(), end: v.string() },
  handler: async (ctx, args) => {
    const user = await writeIdentity(ctx);
    validateDates(args.start, args.end);
    const tool = await ctx.db.get(args.toolId);
    assert(tool && !tool.deleted, "Listing is no longer available.");
    assert(tool.owner !== user.subject, "You cannot borrow your own tool.");
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", tool._id))
      .collect();
    assert(
      !loans.some(
        (l) =>
          l.status === "approved" &&
          overlaps(l.start, l.end, args.start, args.end),
      ),
      "This tool is reserved for those dates.",
    );
    assert(
      !loans.some(
        (l) =>
          l.borrower === user.subject &&
          l.status === "pending" &&
          overlaps(l.start, l.end, args.start, args.end),
      ),
      "You already have a pending request for those dates.",
    );
    await loanCapacity(ctx);
    const id = await ctx.db.insert("loans", {
      ...args,
      owner: tool.owner,
      borrower: user.subject,
      status: "pending",
    });
    const loan = await ctx.db.get(id);
    assert(loan, "Request could not be created.");
    await enqueue(ctx, loan, "request", `${id}:pending`);
    return id;
  },
});
export const transition = mutation({
  args: {
    id: v.id("loans"),
    status: v.union(
      v.literal("approved"),
      v.literal("declined"),
      v.literal("cancelled"),
      v.literal("returned"),
    ),
  },
  handler: async (ctx, { id, status }) => {
    const user = await writeIdentity(ctx);
    const loan = await ctx.db.get(id);
    assert(loan, "Request not found.");
    if (status === "approved" || status === "declined") {
      assert(
        loan.owner === user.subject,
        "Only the lender can approve or decline.",
      );
      assert(loan.status === "pending", "This request is no longer pending.");
      if (status === "approved") {
        assert(loan.end >= today(), "These dates have already passed.");
        const tool = await ctx.db.get(loan.toolId);
        assert(tool && !tool.deleted, "Listing no longer exists.");
        const others = await ctx.db
          .query("loans")
          .withIndex("by_tool", (q) => q.eq("toolId", loan.toolId))
          .collect();
        assert(
          !others.some(
            (l) =>
              l.status === "approved" &&
              overlaps(l.start, l.end, loan.start, loan.end),
          ),
          "Another approved loan overlaps these dates.",
        );
        assert(
          !others.some((l) => l.status === "approved" && l.end < today()),
          "The previous loan is overdue. Mark it returned first.",
        );
      }
    } else if (status === "cancelled") {
      assert(loan.borrower === user.subject, "Only the borrower can cancel.");
      assert(
        loan.status === "pending",
        "Only pending requests can be cancelled.",
      );
    } else {
      assert(
        loan.owner === user.subject || loan.borrower === user.subject,
        "Only a loan participant can mark it returned.",
      );
      assert(
        loan.status === "approved",
        "Only approved loans can be returned.",
      );
    }
    await ctx.db.patch(id, { status });
    await emitStatus(ctx, id, user.subject);
  },
});
