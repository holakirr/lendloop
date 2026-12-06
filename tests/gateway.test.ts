// @vitest-environment node
import { it, expect, vi } from "vitest";
import { createHmac } from "node:crypto";
import type { AddressInfo } from "node:net";
import { gateway, validEnvelope } from "../deploy/webhook-gateway.mjs";
const secret = "x".repeat(32);
const seal = (data: unknown) => {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const payload = Buffer.from(JSON.stringify(data)).toString("base64");
  return {
    timestamp,
    payload,
    signature: createHmac("sha256", secret)
      .update(timestamp + "." + payload)
      .digest("hex"),
  };
};
it("gateway verifies signature, freshness, key and payload bounds", () => {
  const e = seal({ eventId: "fixture" });
  expect(validEnvelope(e, secret)).toBe(true);
  expect(validEnvelope({ ...e, payload: "x" }, secret)).toBe(false);
  expect(validEnvelope(e, secret, Date.now() + 301000)).toBe(false);
  expect(validEnvelope(e, "y".repeat(32))).toBe(false);
  expect(validEnvelope({ ...e, payload: "x".repeat(17000) }, secret)).toBe(
    false,
  );
});
it("only forwards a signed exact route; rejects editor access and oversized data", async () => {
  const forward = vi
    .fn()
    .mockResolvedValue(new Response("{}", { status: 200 }));
  const server = gateway({ secret, forward });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    expect((await fetch(url + "/rest/settings")).status).toBe(404);
    expect(
      (await fetch(url + "/lendloop-webhook", { method: "POST", body: "{}" }))
        .status,
    ).toBe(401);
    expect(
      (
        await fetch(url + "/lendloop-webhook", {
          method: "POST",
          body: "x".repeat(17000),
        })
      ).status,
    ).toBe(413);
    expect(forward).not.toHaveBeenCalled();
    const body = JSON.stringify(seal({ eventId: "fixture" }));
    expect(
      (await fetch(url + "/lendloop-webhook", { method: "POST", body })).status,
    ).toBe(200);
    expect(forward.mock.calls[0][1].body).toBe(body);
    forward.mockRejectedValueOnce(new Error("private upstream detail"));
    const response = await fetch(url + "/lendloop-webhook", {
      method: "POST",
      body,
    });
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("private upstream detail");
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((e) => (e ? reject(e) : resolve())),
    );
  }
});
