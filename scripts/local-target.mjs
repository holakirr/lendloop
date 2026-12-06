import { existsSync } from "node:fs";
// Evaluation scripts must not inherit a higher-priority cloud/self-hosted target.
/** @param {Record<string, string | undefined>} [env] */
export function assertLocalTarget(env = process.env) {
  for (const key of [
    "CONVEX_DEPLOY_KEY",
    "CONVEX_DEPLOYMENT_TOKEN",
    "CONVEX_SELF_HOSTED_URL",
    "CONVEX_SELF_HOSTED_ADMIN_KEY",
    "CONVEX_OVERRIDE_ACCESS_TOKEN",
  ]) {
    if (env[key])
      throw new Error(`Unset ${key} before running local evaluation scripts.`);
  }
  if (
    !["anonymous", "local"].includes(
      (env.CONVEX_DEPLOYMENT ?? "").split(":")[0],
    )
  )
    throw new Error(
      "Select an anonymous or local Convex deployment; cloud targets are refused.",
    );
  let url;
  try {
    url = new URL(env.NEXT_PUBLIC_CONVEX_URL);
  } catch {
    throw new Error("Local Convex URL required.");
  }
  if (
    url.protocol !== "http:" ||
    !["localhost", "127.0.0.1"].includes(url.hostname) ||
    !url.port ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error(
      "Use the loopback HTTP origin of a disposable local Convex deployment.",
    );
}

// Match Convex CLI precedence: existing process env, then .env.local, then .env.
export function loadLocalEvaluationEnv() {
  process.loadEnvFile(".env.local");
  if (existsSync(".env")) process.loadEnvFile(".env");
  assertLocalTarget();
}
