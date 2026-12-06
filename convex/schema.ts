import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
export const loanStatus = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
);
export const eventState = v.union(
  v.literal("skipped"),
  v.literal("pending"),
  v.literal("delivered"),
  v.literal("failed"),
);
export default defineSchema({
  writeLimits: defineTable({
    subject: v.string(),
    minute: v.number(),
    count: v.number(),
  }).index("by_subject", ["subject"]),
  profiles: defineTable({ subject: v.string(), trusted: v.boolean() }).index(
    "by_subject",
    ["subject"],
  ),
  tools: defineTable({
    owner: v.string(),
    name: v.string(),
    category: v.string(),
    condition: v.string(),
    description: v.string(),
    deleted: v.boolean(),
  }).index("by_owner", ["owner"]),
  loans: defineTable({
    toolId: v.id("tools"),
    owner: v.string(),
    borrower: v.string(),
    start: v.string(),
    end: v.string(),
    status: loanStatus,
  })
    .index("by_tool", ["toolId"])
    .index("by_owner", ["owner"])
    .index("by_borrower", ["borrower"]),
  events: defineTable({
    loanId: v.id("loans"),
    key: v.string(),
    kind: v.union(
      v.literal("request"),
      v.literal("status"),
      v.literal("reminder"),
    ),
    recipient: v.string(),
    status: loanStatus,
    state: eventState,
    attempts: v.number(),
    nextAt: v.number(),
    error: v.optional(v.string()),
    deliveredAt: v.optional(v.number()),
  })
    .index("by_key", ["key"])
    .index("by_loan", ["loanId"])
    .index("by_state", ["state", "nextAt"]),
  notifications: defineTable({
    eventId: v.id("events"),
    loanId: v.id("loans"),
    recipient: v.string(),
    kind: v.string(),
    status: v.string(),
  }).index("by_event", ["eventId"]),
  integrationErrors: defineTable({
    executionId: v.string(),
    workflow: v.string(),
    at: v.number(),
  }).index("by_execution", ["executionId"]),
});
