// @vitest-environment node
import { it, expect } from "vitest";
import { assertLocalTarget } from "../scripts/local-target.mjs";
const base = {
  CONVEX_DEPLOYMENT: "anonymous:example",
  NEXT_PUBLIC_CONVEX_URL: "http://127.0.0.1:3210",
};
it("accepts anonymous and owned local deployments", () => {
  for (const kind of ["anonymous", "local"])
    expect(() =>
      assertLocalTarget({ ...base, CONVEX_DEPLOYMENT: `${kind}:example` }),
    ).not.toThrow();
});
it("refuses higher-priority CLI target overrides before any mutation without printing secrets", () => {
  for (const key of [
    "CONVEX_DEPLOY_KEY",
    "CONVEX_DEPLOYMENT_TOKEN",
    "CONVEX_SELF_HOSTED_URL",
    "CONVEX_SELF_HOSTED_ADMIN_KEY",
    "CONVEX_OVERRIDE_ACCESS_TOKEN",
  ]) {
    const run = () => assertLocalTarget({ ...base, [key]: "sensitive-value" });
    expect(run).toThrow(key);
    try {
      run();
    } catch (e) {
      expect(String(e)).not.toContain("sensitive-value");
    }
  }
});
it("rejects cloud selections and misleading loopback URL prefixes", () => {
  expect(() =>
    assertLocalTarget({ ...base, CONVEX_DEPLOYMENT: "prod:example" }),
  ).toThrow("cloud");
  for (const url of [
    "https://example.convex.cloud",
    "http://localhost:3210@evil.example",
    "http://localhost:3210/remote",
    "http://localhost.evil:3210",
    "http://localhost:3210?target=evil",
  ])
    expect(() =>
      assertLocalTarget({ ...base, NEXT_PUBLIC_CONVEX_URL: url }),
    ).toThrow();
});
