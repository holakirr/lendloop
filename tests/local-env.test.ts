// @vitest-environment node
import { it, expect } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
const helper = pathToFileURL(
  join(process.cwd(), "scripts/local-target.mjs"),
).href;
function run(fallback: string) {
  const dir = mkdtempSync(join(tmpdir(), "lendloop-env-"));
  try {
    writeFileSync(
      join(dir, ".env.local"),
      "CONVEX_DEPLOYMENT=anonymous:test-fixture\nNEXT_PUBLIC_CONVEX_URL=http://127.0.0.1:3210\n",
    );
    writeFileSync(join(dir, ".env"), fallback);
    const env = { ...process.env };
    for (const key of Object.keys(env))
      if (key.startsWith("CONVEX_") || key === "NEXT_PUBLIC_CONVEX_URL")
        delete env[key];
    return spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import {loadLocalEvaluationEnv} from ${JSON.stringify(helper)};loadLocalEvaluationEnv();`,
      ],
      { cwd: dir, env, encoding: "utf8", timeout: 5000 },
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
it("checks deployment-key and token aliases loaded only from .env fallback", () => {
  for (const key of ["CONVEX_DEPLOY_KEY", "CONVEX_DEPLOYMENT_TOKEN"]) {
    const result = run(`${key}=synthetic-key-for-refusal\n`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`Unset ${key}`);
    expect(result.stderr).not.toContain("synthetic-key-for-refusal");
  }
});
it("preserves .env.local precedence over fallback deployment and URL", () => {
  const result = run(
    "CONVEX_DEPLOYMENT=prod:cloud-fixture\nNEXT_PUBLIC_CONVEX_URL=https://cloud.example\n",
  );
  expect(result.status).toBe(0);
});
