import { it, expect, vi, afterEach } from "vitest";
import { seal, open } from "../convex/lib/signing";
import { convexTest } from "convex-test";
import schema from "../convex/schema";
const modules = import.meta.glob("../convex/**/*.ts");
const secret = "a".repeat(32);
afterEach(() => vi.unstubAllEnvs());
it("signs Unicode, detects tampering, expiration and wrong direction key", async () => {
  const message = { text: "Garden ☘", ids: [1, 2] };
  const envelope = await seal(message, secret);
  expect(await open(envelope, secret)).toEqual(message);
  await expect(
    open({ ...envelope, payload: btoa("{}") }, secret),
  ).rejects.toThrow("signature");
  await expect(open(envelope, "b".repeat(32))).rejects.toThrow("signature");
  await expect(open(envelope, secret, Date.now() + 301000)).rejects.toThrow(
    "expired",
  );
  await expect(seal(message, "short")).rejects.toThrow("32");
});
it("rejects unsigned, malformed and oversized HTTP requests", async () => {
  vi.stubEnv("N8N_TO_CONVEX_SECRET", secret);
  vi.stubEnv("CONVEX_TO_N8N_SECRET", "b".repeat(32));
  const t = convexTest(schema, modules);
  expect(
    (await t.fetch("/automation/overdue", { method: "POST", body: "{}" }))
      .status,
  ).toBe(401);
  expect(
    (
      await t.fetch("/automation/overdue", {
        method: "POST",
        body: "x".repeat(17000),
      })
    ).status,
  ).toBe(413);
  const res = await t.fetch("/automation/overdue", {
    method: "POST",
    body: JSON.stringify(await seal({}, secret)),
  });
  expect(res.status).toBe(200);
  expect(await open(await res.json(), "b".repeat(32))).toEqual([]);
  expect(
    (
      await t.fetch("/automation/overdue", {
        method: "POST",
        body: JSON.stringify(await seal({ unexpected: "value" }, secret)),
      })
    ).status,
  ).toBe(400);
  expect(
    (
      await t.fetch("/automation/complete", {
        method: "POST",
        body: JSON.stringify(await seal({ eventId: "wrong-id" }, secret)),
      })
    ).status,
  ).toBe(400);
});
