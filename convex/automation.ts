import { writeIdentity } from "./lib/demo";
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { assert, identity } from "./lib/auth";
import { enqueue } from "./lib/events";
import { today } from "./lib/dates";
import { seal } from "./lib/signing";
export const get = internalQuery({
  args: { eventId: v.id("events") },
  handler: (ctx, { eventId }) => ctx.db.get(eventId),
});
export const dispatch = internalAction({
  args: { eventId: v.id("events") },
  handler: async (ctx, { eventId }) => {
    const event = await ctx.runQuery(internal.automation.get, { eventId });
    if (!event || event.state !== "pending" || event.nextAt > Date.now())
      return;
    try {
      const url = process.env.N8N_WEBHOOK_URL;
      if (!url) throw new Error("Webhook URL is not configured");
      const envelope = await seal(
        {
          eventId: event._id,
          loanId: event.loanId,
          kind: event.kind,
          status: event.status,
          recipient: event.recipient,
        },
        process.env.CONVEX_TO_N8N_SECRET ?? "",
      );
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(envelope),
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new Error("Webhook rejected");
      const current = await ctx.runQuery(internal.automation.get, { eventId });
      if (current?.state !== "delivered" && current?.state !== "skipped")
        throw new Error("Notification write-back missing");
    } catch {
      // Deliberately exclude external bodies, URLs, credentials and recipient data.
      await ctx.runMutation(internal.automation.failure, { eventId });
    }
  },
});
export const failure = internalMutation({
  args: { eventId: v.id("events") },
  handler: async (ctx, { eventId }) => {
    const e = await ctx.db.get(eventId);
    if (!e || e.state !== "pending") return;
    const attempts = e.attempts + 1;
    const nextAt = Date.now() + 60000 * 2 ** Math.min(attempts - 1, 6);
    await ctx.db.patch(eventId, {
      attempts,
      state: attempts >= 5 ? "failed" : "pending",
      error:
        "Delivery failed. Check the n8n execution and integration configuration.",
      nextAt,
    });
    if (attempts < 5)
      await ctx.scheduler.runAfter(
        nextAt - Date.now(),
        internal.automation.dispatch,
        { eventId },
      );
  },
});
export const recover = internalMutation({
  args: {},
  handler: async (ctx) => {
    const due = await ctx.db
      .query("events")
      .withIndex("by_state", (q) =>
        q.eq("state", "pending").lte("nextAt", Date.now()),
      )
      .take(100);
    for (const event of due)
      await ctx.scheduler.runAfter(0, internal.automation.dispatch, {
        eventId: event._id,
      });
  },
});
export const overdue = internalMutation({
  args: {},
  handler: async (ctx) => {
    const loans = await ctx.db.query("loans").collect();
    const jobs = [];
    for (const loan of loans.filter(
      (l) => l.status === "approved" && l.end < today(),
    )) {
      const id = await enqueue(
        ctx,
        loan,
        "reminder",
        `${loan._id}:reminder:${today()}`,
        300000,
      );
      const e = await ctx.db.get(id);
      if (e && e.state !== "delivered")
        jobs.push({
          eventId: id,
          loanId: loan._id,
          kind: e.kind,
          status: e.status,
          recipient: e.recipient,
        });
    }
    return jobs;
  },
});
export const complete = internalMutation({
  args: { eventId: v.id("events") },
  handler: async (ctx, { eventId }) => {
    const e = await ctx.db.get(eventId);
    assert(e, "Unknown event.");
    if (e.kind === "reminder") {
      const loan = await ctx.db.get(e.loanId);
      if (!loan || loan.status !== "approved" || loan.end >= today()) {
        await ctx.db.patch(eventId, { state: "skipped", error: undefined });
        return { ok: true, duplicate: false, skipped: true };
      }
    }
    const existing = await ctx.db
      .query("notifications")
      .withIndex("by_event", (q) => q.eq("eventId", eventId))
      .unique();
    if (!existing)
      await ctx.db.insert("notifications", {
        eventId,
        loanId: e.loanId,
        recipient: e.recipient,
        kind: e.kind,
        status: e.status,
      });
    await ctx.db.patch(eventId, {
      state: "delivered",
      deliveredAt: e.deliveredAt ?? Date.now(),
      error: undefined,
    });
    return { ok: true, duplicate: !!existing };
  },
});
export const error = internalMutation({
  args: { executionId: v.string(), workflow: v.string() },
  handler: async (ctx, args) => {
    assert(
      args.executionId.length <= 100 && args.workflow.length <= 100,
      "Invalid error reference.",
    );
    if (
      !(await ctx.db
        .query("integrationErrors")
        .withIndex("by_execution", (q) => q.eq("executionId", args.executionId))
        .unique())
    )
      await ctx.db.insert("integrationErrors", { ...args, at: Date.now() });
    return { ok: true };
  },
});
export const retry = mutation({
  args: { eventId: v.id("events") },
  handler: async (ctx, { eventId }) => {
    assert((await writeIdentity(ctx)).admin, "Admin access required.");
    const e = await ctx.db.get(eventId);
    assert(e && e.state === "failed", "Only failed events can be retried.");
    await ctx.db.patch(eventId, {
      state: "pending",
      attempts: 0,
      nextAt: Date.now(),
      error: undefined,
    });
    await ctx.scheduler.runAfter(0, internal.automation.dispatch, { eventId });
  },
});
export const errors = query({
  args: {},
  handler: async (ctx) => {
    assert((await identity(ctx)).admin, "Admin access required.");
    return ctx.db.query("integrationErrors").order("desc").take(20);
  },
});
