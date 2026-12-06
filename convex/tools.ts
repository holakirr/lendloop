import { writeIdentity, listingCapacity } from "./lib/demo";
import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { assert, identity } from "./lib/auth";
import { today } from "./lib/dates";
import { emitStatus } from "./lib/events";
export const categories = [
  "Power tools",
  "Garden",
  "Kitchen",
  "Camping",
  "Hand tools",
  "Other",
];
const fields = {
  name: v.string(),
  category: v.string(),
  condition: v.string(),
  description: v.string(),
};
function clean(a: {
  name: string;
  category: string;
  condition: string;
  description: string;
}) {
  const data = {
    name: a.name.trim(),
    category: a.category,
    condition: a.condition,
    description: a.description.trim(),
  };
  assert(
    data.name.length >= 2 && data.name.length <= 80,
    "Name must contain 2–80 characters.",
  );
  assert(categories.includes(data.category), "Choose a category.");
  assert(
    ["Like new", "Good", "Well used"].includes(data.condition),
    "Choose a condition.",
  );
  assert(
    data.description.length >= 5 && data.description.length <= 500,
    "Description must contain 5–500 characters.",
  );
  return data;
}
export const publicList = query({
  args: {},
  handler: async (ctx) => {
    const occupied = new Set(
      (await ctx.db.query("loans").collect())
        .filter((loan) => loan.status === "approved" && loan.start <= today())
        .map((loan) => loan.toolId),
    );
    return (await ctx.db.query("tools").collect())
      .filter((tool) => !tool.deleted && !occupied.has(tool._id))
      .map((tool) => ({ name: tool.name, category: tool.category }));
  },
});
export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await identity(ctx);
    return { ...user };
  },
});
export const list = query({
  args: {},
  handler: async (ctx) => {
    await identity(ctx);
    const tools = await ctx.db.query("tools").collect();
    return await Promise.all(
      tools
        .filter((t) => !t.deleted)
        .map(async (tool) => {
          const profile = await ctx.db
            .query("profiles")
            .withIndex("by_subject", (q) => q.eq("subject", tool.owner))
            .unique();
          const loans = await ctx.db
            .query("loans")
            .withIndex("by_tool", (q) => q.eq("toolId", tool._id))
            .collect();
          return {
            ...tool,
            trusted: profile?.trusted ?? false,
            availability: loans.some(
              (l) => l.status === "approved" && l.start <= today(),
            )
              ? "On loan"
              : "Available",
            reservations: loans
              .filter((l) => l.status === "approved")
              .map((l) => ({ start: l.start, end: l.end })),
          };
        }),
    );
  },
});
export const save = mutation({
  args: { ...fields, id: v.optional(v.id("tools")) },
  handler: async (ctx, args) => {
    const user = await writeIdentity(ctx);
    const data = clean(args);
    if (args.id) {
      const tool = await ctx.db.get(args.id);
      assert(
        tool && !tool.deleted && tool.owner === user.subject,
        "Only the owner can edit this listing.",
      );
      await ctx.db.patch(args.id, data);
      return args.id;
    }
    await listingCapacity(ctx, user.subject);
    return ctx.db.insert("tools", {
      ...data,
      owner: user.subject,
      deleted: false,
    });
  },
});
export const remove = mutation({
  args: { id: v.id("tools") },
  handler: async (ctx, { id }) => {
    const user = await writeIdentity(ctx);
    const tool = await ctx.db.get(id);
    assert(
      tool && !tool.deleted && (tool.owner === user.subject || user.admin),
      "Listing not found or access denied.",
    );
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", id))
      .collect();
    if (!user.admin)
      assert(
        !loans.some((l) => l.status === "approved" || l.status === "pending"),
        "Resolve pending requests and active loans before removing this listing.",
      );
    for (const loan of loans.filter((l) => l.status === "pending")) {
      await ctx.db.patch(loan._id, { status: "declined" });
      await emitStatus(ctx, loan._id);
    }
    await ctx.db.patch(id, { deleted: true });
  },
});
export const trust = mutation({
  args: { owner: v.string(), trusted: v.boolean() },
  handler: async (ctx, { owner, trusted }) => {
    assert((await writeIdentity(ctx)).admin, "Admin access required.");
    assert(
      await ctx.db
        .query("tools")
        .withIndex("by_owner", (q) => q.eq("owner", owner))
        .first(),
      "Lender not found.",
    );
    const existing = await ctx.db
      .query("profiles")
      .withIndex("by_subject", (q) => q.eq("subject", owner))
      .unique();
    if (existing) await ctx.db.patch(existing._id, { trusted });
    else await ctx.db.insert("profiles", { subject: owner, trusted });
  },
});
