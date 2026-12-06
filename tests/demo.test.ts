/// <reference types="vite/client" />
import { it, expect, vi, afterEach } from "vitest";
import { convexTest } from "convex-test";
import schema from "../convex/schema";
import { api } from "../convex/_generated/api";
const modules = import.meta.glob("../convex/**/*.ts");
const form = {
  name: "Demo drill",
  category: "Power tools",
  condition: "Good",
  description: "Synthetic demo listing.",
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});
it("demo enforces account listing capacity without leaking another account", async () => {
  vi.stubEnv("DEMO_MODE", "true");
  const t = convexTest(schema, modules);
  const owner = t.withIdentity({ subject: "owner" });
  for (let i = 0; i < 10; i++)
    await owner.mutation(api.tools.save, { ...form, name: `Tool ${i}` });
  await expect(owner.mutation(api.tools.save, form)).rejects.toThrow(
    "10 active",
  );
  await t.withIdentity({ subject: "other" }).mutation(api.tools.save, form);
});
it("demo rate limits valid writes transactionally and permits the next window", async () => {
  vi.useFakeTimers();
  vi.stubEnv("DEMO_MODE", "true");
  const t = convexTest(schema, modules);
  const owner = t.withIdentity({ subject: "owner" });
  const id = await owner.mutation(api.tools.save, form);
  for (let i = 0; i < 19; i++)
    await owner.mutation(api.tools.save, { ...form, id });
  await expect(owner.mutation(api.tools.save, { ...form, id })).rejects.toThrow(
    "wait a minute",
  );
  vi.advanceTimersByTime(60000);
  await owner.mutation(api.tools.save, { ...form, id });
});
it("demo caps stored listings even after deletion and caps stored loans", async () => {
  vi.stubEnv("DEMO_MODE", "true");
  const t = convexTest(schema, modules);
  const owner = t.withIdentity({ subject: "owner" });
  const id = await owner.mutation(api.tools.save, form);
  await t.run(async (ctx) => {
    for (let i = 0; i < 59; i++)
      await ctx.db.insert("tools", {
        ...form,
        owner: "fixture",
        deleted: true,
      });
    for (let i = 0; i < 300; i++)
      await ctx.db.insert("loans", {
        toolId: id,
        owner: "owner",
        borrower: "fixture",
        start: "2026-01-01",
        end: "2026-01-02",
        status: "returned",
      });
  });
  await expect(owner.mutation(api.tools.save, form)).rejects.toThrow(
    "listing capacity",
  );
  const date = new Date().toISOString().slice(0, 10);
  await expect(
    t
      .withIdentity({ subject: "borrower" })
      .mutation(api.loans.request, { toolId: id, start: date, end: date }),
  ).rejects.toThrow("request capacity");
});
