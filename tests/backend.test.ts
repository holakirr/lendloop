/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";
const modules = import.meta.glob("../convex/**/*.ts");
const form = {
  name: "Cordless drill",
  category: "Power tools",
  condition: "Good",
  description: "Battery and bits included.",
};
const start = () => new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const end = () =>
  new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
function setup() {
  const t = convexTest(schema, modules);
  return {
    t,
    owner: t.withIdentity({ subject: "lender" }),
    borrower: t.withIdentity({ subject: "borrower" }),
    other: t.withIdentity({ subject: "stranger" }),
    admin: t.withIdentity({ subject: "admin" }),
  };
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("ADMIN_SUBJECTS", "admin");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
describe("listing privacy and server authorization", () => {
  it("exposes only name/category publicly and rejects all private anonymous access", async () => {
    const { t, owner } = setup();
    await owner.mutation(api.tools.save, form);
    expect(await t.query(api.tools.publicList)).toEqual([
      { name: form.name, category: form.category },
    ]);
    for (const fn of [
      api.tools.list,
      api.tools.me,
      api.loans.list,
      api.automation.errors,
    ])
      await expect(t.query(fn, {})).rejects.toThrow();
    await expect(t.mutation(api.tools.save, form)).rejects.toThrow("Sign in");
  });
  it("supports own CRUD but blocks foreign edits/deletion and self promotion", async () => {
    const { owner, other, admin } = setup();
    const id = await owner.mutation(api.tools.save, form);
    await expect(
      other.mutation(api.tools.save, { ...form, id, name: "Stolen" }),
    ).rejects.toThrow("Only the owner");
    await expect(other.mutation(api.tools.remove, { id })).rejects.toThrow(
      "access denied",
    );
    await expect(
      other.mutation(api.tools.trust, { owner: "stranger", trusted: true }),
    ).rejects.toThrow("Admin");
    await owner.mutation(api.tools.save, {
      ...form,
      id,
      name: "Updated drill",
    });
    await admin.mutation(api.tools.trust, { owner: "lender", trusted: true });
    expect((await owner.query(api.tools.list))[0].trusted).toBe(true);
    await owner.mutation(api.tools.remove, { id });
    expect(await owner.query(api.tools.list)).toEqual([]);
  });
  it("validates listing bounds and category on server", async () => {
    const { owner } = setup();
    for (const bad of [
      { name: "" },
      { category: "made up" },
      { condition: "broken" },
      { description: "x" },
      { name: "a".repeat(81) },
    ])
      await expect(
        owner.mutation(api.tools.save, { ...form, ...bad }),
      ).rejects.toThrow();
  });
});
describe("loan lifecycle and conflicts", () => {
  it("requests, approves and returns with private activity and idempotent automation", async () => {
    const { t, owner, borrower, other, admin } = setup();
    const toolId = await owner.mutation(api.tools.save, form);
    const id = await borrower.mutation(api.loans.request, {
      toolId,
      start: start(),
      end: end(),
    });
    expect(await other.query(api.loans.list)).toEqual([]);
    expect(await admin.query(api.loans.list)).toHaveLength(1);
    await expect(
      other.mutation(api.loans.transition, { id, status: "approved" }),
    ).rejects.toThrow("Only the lender");
    await expect(
      borrower.mutation(api.loans.transition, { id, status: "approved" }),
    ).rejects.toThrow("Only the lender");
    await owner.mutation(api.loans.transition, { id, status: "approved" });
    await expect(
      other.mutation(api.loans.transition, { id, status: "returned" }),
    ).rejects.toThrow("participant");
    await borrower.mutation(api.loans.transition, { id, status: "returned" });
    const [loan] = await borrower.query(api.loans.list);
    expect(loan.status).toBe("returned");
    expect(loan.activity).toHaveLength(3);
    const eventId = loan.activity[0]._id;
    await t.mutation(internal.automation.complete, { eventId });
    await t.mutation(internal.automation.complete, { eventId });
    expect(
      await t.run((ctx) => ctx.db.query("notifications").collect()),
    ).toHaveLength(1);
  });
  it("prevents approval overlap atomically, including shared boundary dates", async () => {
    const { owner, borrower, other } = setup();
    const toolId = await owner.mutation(api.tools.save, form);
    const a = await borrower.mutation(api.loans.request, {
      toolId,
      start: start(),
      end: end(),
    });
    const b = await other.mutation(api.loans.request, {
      toolId,
      start: end(),
      end: end(),
    });
    const results = await Promise.allSettled([
      owner.mutation(api.loans.transition, { id: a, status: "approved" }),
      owner.mutation(api.loans.transition, { id: b, status: "approved" }),
    ]);
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    await expect(
      other.mutation(api.loans.request, { toolId, start: start(), end: end() }),
    ).rejects.toThrow("reserved");
  });
  it("rejects duplicate requests, own borrowing, invalid dates and transitions", async () => {
    const { owner, borrower } = setup();
    const toolId = await owner.mutation(api.tools.save, form);
    await expect(
      owner.mutation(api.loans.request, { toolId, start: start(), end: end() }),
    ).rejects.toThrow("own tool");
    for (const dates of [
      { start: "2026-02-30", end: "2026-03-02" },
      { start: end(), end: start() },
      { start: "2001-01-01", end: "2001-01-02" },
      { start: start(), end: "2099-12-31" },
    ])
      await expect(
        borrower.mutation(api.loans.request, { toolId, ...dates }),
      ).rejects.toThrow();
    const id = await borrower.mutation(api.loans.request, {
      toolId,
      start: start(),
      end: end(),
    });
    await expect(
      borrower.mutation(api.loans.request, {
        toolId,
        start: start(),
        end: end(),
      }),
    ).rejects.toThrow("already");
    await expect(
      owner.mutation(api.loans.transition, { id, status: "returned" }),
    ).rejects.toThrow("approved");
    await expect(
      owner.mutation(api.loans.transition, { id, status: "cancelled" }),
    ).rejects.toThrow("borrower");
    await borrower.mutation(api.loans.transition, { id, status: "cancelled" });
    await expect(
      owner.mutation(api.loans.transition, { id, status: "approved" }),
    ).rejects.toThrow("pending");
  });
  it("lets admin remove active listing while retaining return and history", async () => {
    const { t, owner, borrower, other, admin } = setup();
    const toolId = await owner.mutation(api.tools.save, form);
    const id = await borrower.mutation(api.loans.request, {
      toolId,
      start: start(),
      end: end(),
    });
    const pending = await other.mutation(api.loans.request, {
      toolId,
      start: start(),
      end: end(),
    });
    await owner.mutation(api.loans.transition, { id, status: "approved" });
    await expect(
      owner.mutation(api.tools.remove, { id: toolId }),
    ).rejects.toThrow("Resolve");
    await admin.mutation(api.tools.remove, { id: toolId });
    expect(await t.query(api.tools.publicList)).toEqual([]);
    expect(
      (await other.query(api.loans.list)).find((l) => l._id === pending)
        ?.status,
    ).toBe("declined");
    await borrower.mutation(api.loans.transition, { id, status: "returned" });
    expect(await admin.query(api.loans.list)).toHaveLength(2);
  });
  it("declines pending requests and permits a new request afterward", async () => {
    const { owner, borrower } = setup();
    const toolId = await owner.mutation(api.tools.save, form);
    const id = await borrower.mutation(api.loans.request, {
      toolId,
      start: start(),
      end: end(),
    });
    await owner.mutation(api.loans.transition, { id, status: "declined" });
    await borrower.mutation(api.loans.request, {
      toolId,
      start: start(),
      end: end(),
    });
  });
});
describe("automation reliability", () => {
  it("deduplicates daily reminders and blocks approval while previous loan is overdue", async () => {
    const { t, owner, borrower, other } = setup();
    const toolId = await owner.mutation(api.tools.save, form);
    const id = await borrower.mutation(api.loans.request, {
      toolId,
      start: start(),
      end: end(),
    });
    await owner.mutation(api.loans.transition, { id, status: "approved" });
    vi.advanceTimersByTime(5 * 86400000);
    const first = await t.mutation(internal.automation.overdue, {});
    const second = await t.mutation(internal.automation.overdue, {});
    expect(first).toHaveLength(1);
    expect(second[0].eventId).toBe(first[0].eventId);
    await t.mutation(internal.automation.complete, {
      eventId: first[0].eventId,
    });
    expect(await t.mutation(internal.automation.overdue, {})).toEqual([]);
    const next = await other.mutation(api.loans.request, {
      toolId,
      start: start(),
      end: end(),
    });
    await expect(
      owner.mutation(api.loans.transition, { id: next, status: "approved" }),
    ).rejects.toThrow("overdue");
  });
  it("records bounded failures, exposes them to participants and permits only admin retry", async () => {
    const { t, owner, borrower, other, admin } = setup();
    const toolId = await owner.mutation(api.tools.save, form);
    await borrower.mutation(api.loans.request, {
      toolId,
      start: start(),
      end: end(),
    });
    const eventId = (await owner.query(api.loans.list))[0].activity[0]._id;
    for (let i = 0; i < 5; i++)
      await t.mutation(internal.automation.failure, { eventId });
    expect((await borrower.query(api.loans.list))[0].activity[0].state).toBe(
      "failed",
    );
    await expect(
      other.mutation(api.automation.retry, { eventId }),
    ).rejects.toThrow("Admin");
    await admin.mutation(api.automation.retry, { eventId });
    expect((await owner.query(api.loans.list))[0].activity[0].state).toBe(
      "pending",
    );
  });
  it("deduplicates workflow error references and limits access", async () => {
    const { t, other, admin } = setup();
    for (let i = 0; i < 2; i++)
      await t.mutation(internal.automation.error, {
        executionId: "42",
        workflow: "overdue",
      });
    await expect(other.query(api.automation.errors)).rejects.toThrow("Admin");
    expect(await admin.query(api.automation.errors)).toHaveLength(1);
  });
});

it("notifies the other participant on cancellation/return and suppresses stale reminders", async () => {
  const { t, owner, borrower } = setup();
  const toolId = await owner.mutation(api.tools.save, form);
  const cancelled = await borrower.mutation(api.loans.request, {
    toolId,
    start: start(),
    end: end(),
  });
  await borrower.mutation(api.loans.transition, {
    id: cancelled,
    status: "cancelled",
  });
  const cancellation = await t.run((ctx) =>
    ctx.db
      .query("events")
      .withIndex("by_key", (q) => q.eq("key", `${cancelled}:cancelled`))
      .unique(),
  );
  expect(cancellation?.recipient).toBe("lender");
  const active = await borrower.mutation(api.loans.request, {
    toolId,
    start: start(),
    end: end(),
  });
  await owner.mutation(api.loans.transition, {
    id: active,
    status: "approved",
  });
  vi.advanceTimersByTime(5 * 86400000);
  const [reminder] = await t.mutation(internal.automation.overdue, {});
  await borrower.mutation(api.loans.transition, {
    id: active,
    status: "returned",
  });
  const result = await t.mutation(internal.automation.complete, {
    eventId: reminder.eventId,
  });
  expect(result).toHaveProperty("skipped", true);
  expect(
    await t.run((ctx) => ctx.db.query("notifications").collect()),
  ).toHaveLength(0);
  const returned = await t.run((ctx) =>
    ctx.db
      .query("events")
      .withIndex("by_key", (q) => q.eq("key", `${active}:returned`))
      .unique(),
  );
  expect(returned?.recipient).toBe("lender");
});
it("records actual dispatch errors without leaking response bodies", async () => {
  const { t, owner, borrower } = setup();
  const toolId = await owner.mutation(api.tools.save, form);
  await borrower.mutation(api.loans.request, {
    toolId,
    start: start(),
    end: end(),
  });
  const eventId = (await owner.query(api.loans.list))[0].activity[0]._id;
  vi.stubEnv("N8N_WEBHOOK_URL", "http://localhost:5678/webhook/test");
  vi.stubEnv("CONVEX_TO_N8N_SECRET", "x".repeat(32));
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response("secret-response", { status: 503 })),
  );
  try {
    await t.action(internal.automation.dispatch, { eventId });
    const event = await t.query(internal.automation.get, { eventId });
    expect(event?.attempts).toBe(1);
    expect(event?.error).not.toContain("secret-response");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("public catalog hides current and overdue loans, and restores returned tools", async () => {
  const { t, owner, borrower } = setup();
  const toolId = await owner.mutation(api.tools.save, form);
  const id = await borrower.mutation(api.loans.request, {
    toolId,
    start: new Date().toISOString().slice(0, 10),
    end: end(),
  });
  await owner.mutation(api.loans.transition, { id, status: "approved" });
  expect(await t.query(api.tools.publicList)).toEqual([]);
  vi.advanceTimersByTime(5 * 86400000);
  expect(await t.query(api.tools.publicList)).toEqual([]);
  await owner.mutation(api.loans.transition, { id, status: "returned" });
  expect(await t.query(api.tools.publicList)).toEqual([
    { name: form.name, category: form.category },
  ]);
});
